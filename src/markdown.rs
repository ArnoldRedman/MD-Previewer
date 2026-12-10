// Markdown 渲染：正文转 HTML、标题锚点、增强特性探测
use crate::assets::{katex_js, mermaid_js, KATEX_CSS};
use crate::escape::{escape_js, html_escape_text};
use crate::sanitize::sanitize_raw_html;
use crate::structured::{render_yaml_front_matter, split_yaml_front_matter};
use pulldown_cmark::Event as MdEvent;
use pulldown_cmark::{html, CowStr, Options, Parser, Tag, TagEnd};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Copy, Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct EnhanceFlags {
    pub(crate) math: bool,
    pub(crate) mermaid: bool,
}

impl EnhanceFlags {
    pub(crate) fn any(self) -> bool {
        self.math || self.mermaid
    }
}
pub(crate) fn md_to_html(md: &str) -> String {
    md_to_html_with_base(md, None)
}

pub(crate) fn md_to_html_with_base(md: &str, base_dir: Option<&Path>) -> String {
    let (front_matter, markdown) = split_yaml_front_matter(md)
        .map(|(metadata, body)| (Some(metadata), body))
        .unwrap_or((None, md));
    let front_matter_line_offset = md[..md.len() - markdown.len()]
        .bytes()
        .filter(|&b| b == b'\n')
        .count();
    let newline_offsets: Vec<usize> = markdown
        .bytes()
        .enumerate()
        .filter_map(|(idx, byte)| (byte == b'\n').then_some(idx))
        .collect();
    let opts = Options::ENABLE_TABLES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_HEADING_ATTRIBUTES
        | Options::ENABLE_MATH
        | Options::ENABLE_GFM;
    let mut raw_events = Vec::new();
    let mut top_block_lines = Vec::new();
    let mut depth = 0usize;
    for (event, range) in Parser::new_ext(markdown, opts).into_offset_iter() {
        if depth == 0 && matches!(event, MdEvent::Start(_)) {
            let line =
                front_matter_line_offset + newline_offsets.partition_point(|&nl| nl < range.start);
            top_block_lines.push(line);
        }
        match event {
            MdEvent::Start(_) => depth += 1,
            MdEvent::End(_) => depth = depth.saturating_sub(1),
            _ => {}
        }
        raw_events.push(event);
    }
    // 过滤必须在 add_mark_highlights 之前，它自己注入的 <mark> 不能被当成用户 HTML 处理；
    // 源码行号注释则在过滤之后按顶层块插入，避免被 HTML 消毒器当成用户注释剥掉
    let events = embed_local_images(
        add_mark_highlights(add_heading_ids(sanitize_raw_html(raw_events))),
        base_dir,
    );
    let mut html_out = String::new();
    if let Some(metadata) = front_matter {
        render_yaml_front_matter(metadata, &mut html_out);
    }
    if markdown.len() >= LAZY_CHUNK_MIN_BYTES {
        push_chunked_html(&mut html_out, events, &top_block_lines);
    } else {
        push_html_with_lines(&mut html_out, events, &top_block_lines);
    }
    html_out
}

/// 在每个顶层块前注入只读注释标记，供分屏预览做行号锚点插值同步
fn push_html_with_lines<'a>(out: &mut String, events: Vec<MdEvent<'a>>, top_block_lines: &[usize]) {
    let mut marked = Vec::with_capacity(events.len() + top_block_lines.len());
    let mut block_idx = 0usize;
    let mut depth = 0usize;
    for event in events {
        let top_level_start = depth == 0 && matches!(event, MdEvent::Start(_));
        if top_level_start {
            if let Some(&line) = top_block_lines.get(block_idx) {
                marked.push(MdEvent::Html(CowStr::from(format!(
                    "<!--mdp-line:{line}-->\n"
                ))));
            }
            block_idx += 1;
        }
        match event {
            MdEvent::Start(_) => depth += 1,
            MdEvent::End(_) => depth = depth.saturating_sub(1),
            _ => {}
        }
        marked.push(event);
    }
    html::push_html(out, marked.into_iter());
}

/// 超过这个体积的 Markdown 才会把顶层块分组：分组只为大文件的懒布局服务，
/// 小文档保持原来的平铺结构，样式与脚本行为一个字节都不变
const LAZY_CHUNK_MIN_BYTES: usize = 256 * 1024;

/// 每组多少个顶层块。块数决定懒布局的粒度：组太大一屏内就要排一大段，
/// 组太小页面要记住太多预估高度
const LAZY_BLOCKS_PER_CHUNK: usize = 100;

/// 把顶层块按组包进 `<div class="mdp-md-chunk">`，页面用 content-visibility
/// 跳过屏外组的布局（几十万个节点一次性重排是秒级开销）。
/// 只在事件层分组、直接写进 HTML：在页面里搬节点实测 2.4 万个节点要 16 秒
fn push_chunked_html<'a>(out: &mut String, events: Vec<MdEvent<'a>>, top_block_lines: &[usize]) {
    let mut group: Vec<MdEvent<'a>> = Vec::new();
    let mut blocks = 0usize;
    let mut depth = 0usize;
    for event in events {
        // 深度回到 0 之后再来的 Start 就是下一个顶层块
        let top_level_start = depth == 0 && matches!(event, MdEvent::Start(_));
        if top_level_start && blocks > 0 && blocks % LAZY_BLOCKS_PER_CHUNK == 0 {
            flush_chunk(out, &mut group);
        }
        if top_level_start {
            if let Some(&line) = top_block_lines.get(blocks) {
                group.push(MdEvent::Html(CowStr::from(format!(
                    "<!--mdp-line:{line}-->\n"
                ))));
            }
            blocks += 1;
        }
        match event {
            MdEvent::Start(_) => depth += 1,
            MdEvent::End(_) => depth = depth.saturating_sub(1),
            _ => {}
        }
        group.push(event);
    }
    flush_chunk(out, &mut group);
}

fn flush_chunk<'a>(out: &mut String, group: &mut Vec<MdEvent<'a>>) {
    if group.is_empty() {
        return;
    }
    out.push_str("<div class=\"mdp-md-chunk\">");
    html::push_html(out, group.drain(..));
    out.push_str("</div>\n");
}

fn embed_local_images<'a>(events: Vec<MdEvent<'a>>, base_dir: Option<&Path>) -> Vec<MdEvent<'a>> {
    let Some(base_dir) = base_dir else {
        return events;
    };

    events
        .into_iter()
        .map(|event| match event {
            MdEvent::Start(Tag::Image {
                link_type,
                dest_url,
                title,
                id,
            }) => {
                let embedded = local_image_data_url(base_dir, dest_url.as_ref());
                MdEvent::Start(Tag::Image {
                    link_type,
                    dest_url: embedded.map(CowStr::from).unwrap_or(dest_url),
                    title,
                    id,
                })
            }
            _ => event,
        })
        .collect()
}

fn local_image_data_url(base_dir: &Path, url: &str) -> Option<String> {
    // shortcut: 本地图片以 base64 内嵌，单篇含多张几 MB 大图并实时分屏编辑卡顿时改走自定义协议
    let image_path = resolve_local_relative_image_path(base_dir, url)?;
    let mime = image_mime_type(&image_path)?;
    let bytes = fs::read(image_path).ok()?;
    Some(format!("data:{mime};base64,{}", base64_encode(&bytes)))
}

fn resolve_local_relative_image_path(base_dir: &Path, url: &str) -> Option<PathBuf> {
    let path_part = url.split(['#', '?']).next()?.trim();
    if !is_local_relative_url(path_part) {
        return None;
    }

    // 允许经 `..` 引用上级或兄弟目录的本地图片，但拒绝越过根目录或注入绝对路径/盘符
    let mut candidate = base_dir.to_path_buf();
    let mut last_is_normal = false;
    for segment in path_part.split('/') {
        if segment.is_empty() || segment == "." {
            continue;
        }
        let decoded = percent_decode_path_segment(segment)?;
        let segment_path = Path::new(&decoded);
        for component in segment_path.components() {
            match component {
                Component::CurDir => continue,
                Component::Normal(part) => {
                    candidate.push(part);
                    last_is_normal = true;
                }
                Component::ParentDir => {
                    match candidate.components().next_back() {
                        Some(Component::Normal(_)) => {
                            candidate.pop();
                        }
                        Some(Component::RootDir | Component::Prefix(_)) => return None,
                        _ => candidate.push(Component::ParentDir),
                    }
                    last_is_normal = false;
                }
                Component::RootDir | Component::Prefix(_) => return None,
            }
        }
    }

    if !last_is_normal || candidate == base_dir {
        return None;
    }
    Some(candidate)
}

fn is_local_relative_url(url: &str) -> bool {
    !url.is_empty()
        && !url.starts_with('#')
        && !url.starts_with('/')
        && !url.starts_with('\\')
        && !url.starts_with("//")
        && !url.contains(':')
}

fn percent_decode_path_segment(segment: &str) -> Option<String> {
    let bytes = segment.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hi = bytes.get(i + 1).and_then(|b| hex_value(*b))?;
            let lo = bytes.get(i + 2).and_then(|b| hex_value(*b))?;
            out.push((hi << 4) | lo);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn image_mime_type(path: &Path) -> Option<&'static str> {
    match path
        .extension()?
        .to_string_lossy()
        .to_ascii_lowercase()
        .as_str()
    {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        "bmp" => Some("image/bmp"),
        "ico" => Some("image/x-icon"),
        "avif" => Some("image/avif"),
        _ => None,
    }
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((bytes.len() + 2) / 3) * 4);
    let mut chunks = bytes.chunks_exact(3);
    for chunk in &mut chunks {
        let n = ((chunk[0] as u32) << 16) | ((chunk[1] as u32) << 8) | chunk[2] as u32;
        out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 6) & 0x3f) as usize] as char);
        out.push(TABLE[(n & 0x3f) as usize] as char);
    }

    match chunks.remainder() {
        [a] => {
            let n = (*a as u32) << 16;
            out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
            out.push('=');
            out.push('=');
        }
        [a, b] => {
            let n = ((*a as u32) << 16) | ((*b as u32) << 8);
            out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
            out.push(TABLE[((n >> 6) & 0x3f) as usize] as char);
            out.push('=');
        }
        _ => {}
    }

    out
}

pub(crate) fn base64_decode(input: &str) -> Option<Vec<u8>> {
    fn val(byte: u8) -> Option<u8> {
        match byte {
            b'A'..=b'Z' => Some(byte - b'A'),
            b'a'..=b'z' => Some(byte - b'a' + 26),
            b'0'..=b'9' => Some(byte - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }

    let bytes: Vec<u8> = input.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if bytes.is_empty() || bytes.len() % 4 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity((bytes.len() / 4) * 3);
    for (idx, chunk) in bytes.chunks_exact(4).enumerate() {
        let is_last = idx + 1 == bytes.len() / 4;
        let a = val(chunk[0])?;
        let b = val(chunk[1])?;
        if chunk[2] == b'=' {
            if !is_last || chunk[3] != b'=' {
                return None;
            }
            out.push((a << 2) | (b >> 4));
            break;
        }
        let c = val(chunk[2])?;
        if chunk[3] == b'=' {
            if !is_last {
                return None;
            }
            out.push((a << 2) | (b >> 4));
            out.push((b << 4) | (c >> 2));
            break;
        }
        let d = val(chunk[3])?;
        out.push((a << 2) | (b >> 4));
        out.push((b << 4) | (c >> 2));
        out.push((c << 6) | d);
    }
    Some(out)
}

/// 用户 Markdown 里的原始 HTML 会直接进页面，而页面握着 window.ipc，
/// 一段 `<script>` 或 `onerror` 就能替用户改写当前文件。这里把相邻的 HTML 事件合并后统一过滤：
fn add_mark_highlights<'a>(events: Vec<MdEvent<'a>>) -> Vec<MdEvent<'a>> {
    let mut out = Vec::with_capacity(events.len());

    for event in events {
        match event {
            MdEvent::Text(text) => {
                if text.contains("==") {
                    push_mark_highlight_events(text.as_ref(), &mut out);
                } else {
                    out.push(MdEvent::Text(text));
                }
            }
            _ => out.push(event),
        }
    }

    out
}

fn push_mark_highlight_events<'a>(text: &str, out: &mut Vec<MdEvent<'a>>) {
    let mut rest = text;

    while let Some(open) = rest.find("==") {
        let after_open = open + 2;
        let Some(close_rel) = rest[after_open..].find("==") else {
            break;
        };
        let close = after_open + close_rel;
        let body = &rest[after_open..close];
        if body.trim().is_empty() {
            break;
        }

        if open > 0 {
            out.push(MdEvent::Text(CowStr::Boxed(
                rest[..open].to_string().into_boxed_str(),
            )));
        }
        out.push(MdEvent::Html(CowStr::Borrowed(
            r#"<mark class="mdp-mark">"#,
        )));
        out.push(MdEvent::Text(CowStr::Boxed(
            body.to_string().into_boxed_str(),
        )));
        out.push(MdEvent::Html(CowStr::Borrowed("</mark>")));
        rest = &rest[close + 2..];
    }

    if !rest.is_empty() {
        out.push(MdEvent::Text(CowStr::Boxed(
            rest.to_string().into_boxed_str(),
        )));
    }
}

fn add_heading_ids<'a>(mut events: Vec<MdEvent<'a>>) -> Vec<MdEvent<'a>> {
    let mut seen: HashMap<String, usize> = HashMap::new();

    for i in 0..events.len() {
        let generate_id = match &events[i] {
            MdEvent::Start(Tag::Heading { id: Some(id), .. }) => {
                register_heading_id(id.as_ref(), &mut seen);
                false
            }
            MdEvent::Start(Tag::Heading { id: None, .. }) => true,
            _ => false,
        };

        if !generate_id {
            continue;
        }

        let text = collect_heading_text(&events, i);
        let base = heading_slug(&text);
        let id_value = unique_heading_id(base, &mut seen);
        if let MdEvent::Start(Tag::Heading { id, .. }) = &mut events[i] {
            *id = Some(CowStr::Boxed(id_value.into_boxed_str()));
        }
    }

    events
}

fn collect_heading_text(events: &[MdEvent<'_>], start: usize) -> String {
    let mut text = String::new();

    for event in events.iter().skip(start + 1) {
        match event {
            MdEvent::End(TagEnd::Heading(_)) => break,
            MdEvent::Text(value)
            | MdEvent::Code(value)
            | MdEvent::InlineMath(value)
            | MdEvent::DisplayMath(value) => text.push_str(value.as_ref()),
            MdEvent::SoftBreak | MdEvent::HardBreak => text.push(' '),
            _ => {}
        }
    }

    text
}

fn heading_slug(text: &str) -> String {
    let mut slug = String::new();
    let mut last_dash = false;

    for c in text.trim().chars().flat_map(char::to_lowercase) {
        if c.is_alphanumeric() || c == '_' || c == '-' {
            slug.push(c);
            last_dash = false;
        } else if c.is_whitespace() && !slug.is_empty() && !last_dash {
            slug.push('-');
            last_dash = true;
        }
    }

    while slug.ends_with('-') {
        slug.pop();
    }

    if slug.is_empty() {
        "section".to_string()
    } else {
        slug
    }
}

fn register_heading_id(id: &str, seen: &mut HashMap<String, usize>) {
    if !id.is_empty() {
        *seen.entry(id.to_string()).or_insert(0) += 1;
    }
}

fn unique_heading_id(base: String, seen: &mut HashMap<String, usize>) -> String {
    let count = seen.entry(base.clone()).or_insert(0);
    let id = if *count == 0 {
        base
    } else {
        format!("{base}-{count}")
    };
    *count += 1;
    id
}

/// 纯文本每块的行数：块是 `content-visibility` 的粒度，块内行数决定懒布局的粗细。
/// 十几 MB 的文本整篇一个文本节点时，任何一次重排（缩放、开侧栏、改窗口大小）
/// 都要重新排整篇，分块后屏外的块不参与布局
const PLAIN_TEXT_CHUNK_LINES: usize = 200;

/// 纯文本渲染为保留换行与空格的 HTML 容器，特殊符号统一做 HTML 转义。
/// 按行切成块，块边界只落在换行之后，文本内容与不分块时逐字一致
pub(crate) fn txt_to_html(raw: &str) -> String {
    let mut html = String::with_capacity(raw.len() + raw.len() / 32 + 64);
    html.push_str(r#"<div class="mdp-plain-text">"#);
    let mut chunk = String::new();
    let mut lines = 0;
    for line in raw.split_inclusive('\n') {
        chunk.push_str(line);
        lines += 1;
        if lines == PLAIN_TEXT_CHUNK_LINES {
            push_plain_text_chunk(&mut html, &mut chunk);
            lines = 0;
        }
    }
    push_plain_text_chunk(&mut html, &mut chunk);
    html.push_str("</div>");
    html
}

fn push_plain_text_chunk(html: &mut String, chunk: &mut String) {
    if chunk.is_empty() {
        return;
    }
    html.push_str(r#"<div class="mdp-text-chunk">"#);
    html.push_str(&html_escape_text(chunk));
    html.push_str("</div>");
    chunk.clear();
}

/// 根据文档扩展名分发渲染：txt 走纯文本保留换行，md 走标准 Markdown 解析与增强
fn starts_mermaid_fence(line: &str) -> bool {
    let trimmed = line.trim_start();
    let rest = trimmed
        .strip_prefix("```")
        .or_else(|| trimmed.strip_prefix("~~~"));
    let Some(info) = rest else {
        return false;
    };
    let info = info.trim_start();
    info == "mermaid"
        || info
            .strip_prefix("mermaid")
            .and_then(|s| s.chars().next())
            .map(|c| c.is_whitespace() || c == '{')
            .unwrap_or(false)
}

fn has_unescaped_at(s: &str, index: usize, needle: &str) -> bool {
    if !s[index..].starts_with(needle) {
        return false;
    }
    let mut backslashes = 0;
    for b in s[..index].bytes().rev() {
        if b == b'\\' {
            backslashes += 1;
        } else {
            break;
        }
    }
    backslashes % 2 == 0
}

/// 找 `from` 之后第一个没有被反斜杠转义的 needle
fn find_unescaped(s: &str, needle: &str, from: usize) -> Option<usize> {
    s[from..]
        .match_indices(needle)
        .find(|(index, _)| has_unescaped_at(s, from + index, needle))
        .map(|(index, _)| from + index)
}

fn has_unescaped_pair(s: &str, open: &str, close: &str) -> bool {
    // 命中条件只看「第一个没被转义的开符号之后有没有没被转义的闭符号」：
    // 更靠后的开符号不会带来新的闭符号位置。逐个开符号去扫尾巴在大文档上是 O(n²)，
    // 一千多行的 PowerShell/LaTeX 文档就能把打开文件卡住几十秒
    let Some(start) = find_unescaped(s, open, 0) else {
        return false;
    };
    find_unescaped(s, close, start + open.len()).is_some()
}

/// 行内 `$...$` 的开符号：`$` 本身没被转义，后面既不能是空白也不能是另一个 `$`
fn is_inline_dollar_open(s: &str, bytes: &[u8], i: usize) -> bool {
    if bytes[i] != b'$' || !has_unescaped_at(s, i, "$") {
        return false;
    }
    match bytes.get(i + 1) {
        Some(b'$') | None => false,
        Some(b) => !b.is_ascii_whitespace(),
    }
}

/// 行内 `$...$` 的闭符号：`$` 没被转义，且前一个字符不是空白
fn is_inline_dollar_close(s: &str, bytes: &[u8], i: usize) -> bool {
    bytes[i] == b'$'
        && has_unescaped_at(s, i, "$")
        && bytes
            .get(i.wrapping_sub(1))
            .map(|b| !b.is_ascii_whitespace())
            .unwrap_or(false)
}

fn has_inline_dollar_math(s: &str) -> bool {
    let bytes = s.as_bytes();
    // 闭符号合不合法只和它前一个字符有关，跟开符号无关：
    // 第一个合法开符号找不到闭符号，更靠后的开符号也一样找不到。
    // 原来的写法对每个 `$` 都往尾巴扫一遍，是 O(n²)。
    // 两轮都只在 `$` 位置上做事（match_indices 走 memchr）
    let Some(open) = s
        .match_indices('$')
        .map(|(index, _)| index)
        .find(|&index| is_inline_dollar_open(s, bytes, index))
    else {
        return false;
    };
    s[open + 1..]
        .match_indices('$')
        .map(|(index, _)| open + 1 + index)
        .any(|index| is_inline_dollar_close(s, bytes, index))
}

pub(crate) fn enhance_flags_for(md: &str) -> EnhanceFlags {
    EnhanceFlags {
        math: has_unescaped_pair(md, "$$", "$$")
            || has_unescaped_pair(md, "\\[", "\\]")
            || has_unescaped_pair(md, "\\(", "\\)")
            || has_inline_dollar_math(md),
        mermaid: md.lines().any(starts_mermaid_fence),
    }
}

pub(crate) fn build_enhancer_bootstrap(flags: EnhanceFlags, loaded: EnhanceFlags) -> Vec<String> {
    if !flags.any() {
        return Vec::new();
    }

    let mut scripts = Vec::new();
    if flags.math && !loaded.math {
        let mut js = String::from("(function(){\nif(!window.katex){\n");
        js.push_str(katex_js());
        js.push_str("\n;try{window.katex=katex;}catch(e){}\n}\n");
        js.push_str("if(window.__setKatexCss)window.__setKatexCss('");
        js.push_str(&escape_js(KATEX_CSS));
        js.push_str("');\n})();");
        scripts.push(js);
    }
    if flags.mermaid && !loaded.mermaid {
        // Mermaid's standalone bundle expects global script scope. Keep it
        // out of the function wrapper that is safe for KaTeX/highlight.js.
        let mermaid = mermaid_js();
        let mut js = String::with_capacity(mermaid.len() + 80);
        js.push_str(mermaid);
        js.push_str("\n;try{window.mermaid=mermaid;}catch(e){}\n");
        scripts.push(js);
    }
    scripts.push("if(window.__enhancePreview)window.__enhancePreview();".to_string());
    scripts
}
