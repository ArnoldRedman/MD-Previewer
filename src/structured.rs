// 结构化数据渲染：YAML Frontmatter 属性卡片与 JSON 折叠树视图
use crate::escape::html_escape_text;
use crate::markdown::txt_to_html;

pub(crate) fn split_yaml_front_matter(md: &str) -> Option<(&str, &str)> {
    let mut lines = md.split_inclusive('\n');
    let first = lines.next()?;
    if first.trim_end_matches(['\r', '\n']) != "---" {
        return None;
    }

    let metadata_start = first.len();
    let mut offset = metadata_start;
    for line in lines {
        let value = line.trim_end_matches(['\r', '\n']);
        if value == "---" || value == "..." {
            let metadata = &md[metadata_start..offset];
            let body = &md[offset + line.len()..];
            return Some((metadata, body));
        }
        offset += line.len();
    }
    None
}

enum FrontMatterValue {
    Scalar(String),
    Bool(bool),
    List(Vec<String>),
    Block(String),
    Empty,
}

struct FrontMatterEntry {
    key: String,
    value: FrontMatterValue,
}

/// 将 YAML Frontmatter 渲染为可折叠属性卡片；无法解析为结构化键值时回退到折叠源码块
pub(crate) fn render_yaml_front_matter(metadata: &str, out: &mut String) {
    let trimmed = metadata.trim_end_matches(['\r', '\n']);
    let Some(entries) = parse_yaml_front_matter(trimmed) else {
        out.push_str(r#"<aside class="front-matter"><details class="fm-card" open><summary class="fm-summary"><span class="fm-title" data-fm-title>Properties</span></summary><pre class="fm-raw">"#);
        out.push_str(&html_escape_text(trimmed));
        out.push_str("</pre></details></aside>\n");
        return;
    };

    out.push_str(r#"<aside class="front-matter"><details class="fm-card" open><summary class="fm-summary"><span class="fm-title" data-fm-title>Properties</span><span class="fm-count">"#);
    out.push_str(&entries.len().to_string());
    out.push_str(r#"</span></summary><dl class="fm-list">"#);
    for entry in entries {
        out.push_str(r#"<div class="fm-row"><dt class="fm-key">"#);
        out.push_str(&html_escape_text(&entry.key));
        out.push_str(r#"</dt><dd class="fm-val">"#);
        match entry.value {
            FrontMatterValue::Scalar(text) => {
                out.push_str(&html_escape_text(&text));
            }
            FrontMatterValue::Bool(flag) => {
                let class = if flag {
                    "fm-bool fm-bool-true"
                } else {
                    "fm-bool fm-bool-false"
                };
                out.push_str(&format!(
                    r#"<span class="{class}">{}</span>"#,
                    if flag { "true" } else { "false" }
                ));
            }
            FrontMatterValue::List(items) => {
                out.push_str(r#"<span class="fm-tags">"#);
                for item in items {
                    out.push_str(r#"<span class="fm-tag">"#);
                    out.push_str(&html_escape_text(&item));
                    out.push_str("</span>");
                }
                out.push_str("</span>");
            }
            FrontMatterValue::Block(block) => {
                out.push_str(r#"<div class="fm-block">"#);
                out.push_str(&html_escape_text(&block));
                out.push_str("</div>");
            }
            FrontMatterValue::Empty => {
                out.push_str(r#"<span class="fm-empty">—</span>"#);
            }
        }
        out.push_str("</dd></div>");
    }
    out.push_str("</dl></details></aside>\n");
}

fn parse_yaml_front_matter(raw: &str) -> Option<Vec<FrontMatterEntry>> {
    let lines: Vec<&str> = raw.lines().collect();
    let mut entries = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        let line = lines[i];
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            i += 1;
            continue;
        }
        if line.starts_with([' ', '\t']) {
            return None;
        }

        let (key, rest) = split_yaml_key_value(line)?;
        i += 1;

        let value = if rest.is_empty() {
            let start = i;
            while i < lines.len() {
                let next = lines[i];
                let next_trimmed = next.trim();
                if next_trimmed.is_empty()
                    || next.starts_with([' ', '\t'])
                    || next_trimmed == "-"
                    || next_trimmed.starts_with("- ")
                {
                    i += 1;
                } else {
                    break;
                }
            }
            parse_yaml_continuation(&lines[start..i])
        } else if is_yaml_block_scalar(rest) {
            let folded = rest.starts_with('>');
            let start = i;
            while i < lines.len() {
                let next = lines[i];
                if next.trim().is_empty() || next.starts_with([' ', '\t']) {
                    i += 1;
                } else {
                    break;
                }
            }
            let block = dedent_yaml_lines(&lines[start..i], folded);
            if block.is_empty() {
                FrontMatterValue::Empty
            } else {
                FrontMatterValue::Block(block)
            }
        } else if rest.starts_with('[') && rest.ends_with(']') {
            let items = parse_yaml_inline_list(&rest[1..rest.len() - 1]);
            if items.is_empty() {
                FrontMatterValue::Empty
            } else {
                FrontMatterValue::List(items)
            }
        } else if rest == "true" || rest == "false" {
            FrontMatterValue::Bool(rest == "true")
        } else {
            FrontMatterValue::Scalar(unquote_yaml_scalar(rest))
        };

        entries.push(FrontMatterEntry {
            key: key.to_string(),
            value,
        });
    }

    if entries.is_empty() {
        None
    } else {
        Some(entries)
    }
}

fn split_yaml_key_value(line: &str) -> Option<(&str, &str)> {
    let bytes = line.as_bytes();
    for (idx, &b) in bytes.iter().enumerate() {
        if b == b':' && (idx + 1 == bytes.len() || matches!(bytes[idx + 1], b' ' | b'\t')) {
            let key = line[..idx].trim();
            if key.is_empty() || key.starts_with(['-', '[', '{', '"', '\'']) {
                return None;
            }
            let rest = line[idx + 1..].trim();
            return Some((key, rest));
        }
    }
    None
}

fn is_yaml_block_scalar(value: &str) -> bool {
    matches!(value, "|" | "|-" | "|+" | ">" | ">-" | ">+")
}

fn parse_yaml_continuation(lines: &[&str]) -> FrontMatterValue {
    let non_empty: Vec<&str> = lines
        .iter()
        .copied()
        .filter(|l| {
            let t = l.trim();
            !t.is_empty() && !t.starts_with('#')
        })
        .collect();
    if non_empty.is_empty() {
        return FrontMatterValue::Empty;
    }
    if non_empty
        .iter()
        .all(|l| l.trim_start() == "-" || l.trim_start().starts_with("- "))
    {
        let items: Vec<String> = non_empty
            .iter()
            .filter_map(|l| {
                let item = l.trim_start().strip_prefix('-')?.trim();
                if item.is_empty() {
                    None
                } else {
                    Some(unquote_yaml_scalar(item))
                }
            })
            .collect();
        return if items.is_empty() {
            FrontMatterValue::Empty
        } else {
            FrontMatterValue::List(items)
        };
    }
    let block = dedent_yaml_lines(lines, false);
    if block.is_empty() {
        FrontMatterValue::Empty
    } else {
        FrontMatterValue::Block(block)
    }
}

fn dedent_yaml_lines(lines: &[&str], folded: bool) -> String {
    let mut start = 0;
    let mut end = lines.len();
    while start < end && lines[start].trim().is_empty() {
        start += 1;
    }
    while end > start && lines[end - 1].trim().is_empty() {
        end -= 1;
    }
    let slice = &lines[start..end];
    if slice.is_empty() {
        return String::new();
    }
    let min_indent = slice
        .iter()
        .filter(|l| !l.trim().is_empty())
        .map(|l| l.bytes().take_while(|b| *b == b' ' || *b == b'\t').count())
        .min()
        .unwrap_or(0);
    let cleaned: Vec<&str> = slice
        .iter()
        .map(|l| {
            if l.len() >= min_indent {
                &l[min_indent..]
            } else {
                l.trim_start()
            }
        })
        .collect();
    if folded {
        cleaned.join(" ")
    } else {
        cleaned.join("\n")
    }
}

fn parse_yaml_inline_list(inner: &str) -> Vec<String> {
    let mut items = Vec::new();
    let mut cur = String::new();
    let mut quote: Option<char> = None;
    let mut escape = false;

    for ch in inner.chars() {
        if escape {
            cur.push(ch);
            escape = false;
            continue;
        }
        if let Some(q) = quote {
            if q == '"' && ch == '\\' {
                escape = true;
                cur.push(ch);
            } else if ch == q {
                quote = None;
                cur.push(ch);
            } else {
                cur.push(ch);
            }
            continue;
        }
        match ch {
            '"' | '\'' => {
                quote = Some(ch);
                cur.push(ch);
            }
            ',' => {
                let item = unquote_yaml_scalar(cur.trim());
                if !item.is_empty() {
                    items.push(item);
                }
                cur.clear();
            }
            _ => cur.push(ch),
        }
    }
    let tail = unquote_yaml_scalar(cur.trim());
    if !tail.is_empty() {
        items.push(tail);
    }
    items
}

fn unquote_yaml_scalar(raw: &str) -> String {
    let s = raw.trim();
    if s.len() >= 2 && s.starts_with('"') && s.ends_with('"') {
        let mut out = String::with_capacity(s.len() - 2);
        let mut chars = s[1..s.len() - 1].chars();
        while let Some(ch) = chars.next() {
            if ch == '\\' {
                match chars.next() {
                    Some('n') => out.push('\n'),
                    Some('t') => out.push('\t'),
                    Some('"') => out.push('"'),
                    Some('\\') => out.push('\\'),
                    Some(other) => {
                        out.push('\\');
                        out.push(other);
                    }
                    None => out.push('\\'),
                }
            } else {
                out.push(ch);
            }
        }
        return out;
    }
    if s.len() >= 2 && s.starts_with('\'') && s.ends_with('\'') {
        return s[1..s.len() - 1].replace("''", "'");
    }
    s.to_string()
}

/// 超过 1 MiB 或 1 万节点的 JSON 直接回退到纯文本分块渲染，避免生成过重 DOM
const JSON_TREE_MAX_BYTES: usize = 1024 * 1024;
const JSON_TREE_MAX_NODES: usize = 10_000;
const JSON_DEFAULT_EXPAND_DEPTH: usize = 2;

/// JSON 预览：合法且在阈值内时输出可折叠树 + 源码切换视图；语法错误时给行列提示并展示纯文本
pub(crate) fn json_to_html(raw: &str) -> String {
    if raw.len() > JSON_TREE_MAX_BYTES {
        return txt_to_html(raw);
    }

    let value: serde_json::Value = match serde_json::from_str(raw) {
        Ok(val) => val,
        Err(err) => {
            let mut html = String::with_capacity(raw.len() + 256);
            html.push_str(r#"<div class="mdp-json-invalid"><div class="mdp-json-error">"#);
            html.push_str(&html_escape_text(&format!(
                "JSON syntax error (line {}, col {}): {}",
                err.line(),
                err.column(),
                err
            )));
            html.push_str("</div>");
            html.push_str(&txt_to_html(raw));
            html.push_str("</div>");
            return html;
        }
    };

    if count_json_nodes(&value, JSON_TREE_MAX_NODES + 1) > JSON_TREE_MAX_NODES {
        return txt_to_html(raw);
    }

    let (summary, has_collapsible) = match &value {
        serde_json::Value::Object(map) => (
            format!(
                "Object · {} {}",
                map.len(),
                if map.len() == 1 { "key" } else { "keys" }
            ),
            !map.is_empty(),
        ),
        serde_json::Value::Array(arr) => (
            format!(
                "Array · {} {}",
                arr.len(),
                if arr.len() == 1 { "item" } else { "items" }
            ),
            !arr.is_empty(),
        ),
        serde_json::Value::String(_) => ("String".to_string(), false),
        serde_json::Value::Number(_) => ("Number".to_string(), false),
        serde_json::Value::Bool(_) => ("Boolean".to_string(), false),
        serde_json::Value::Null => ("Null".to_string(), false),
    };

    let mut html = String::with_capacity(raw.len() * 2 + 512);
    html.push_str(
        r#"<div class="mdp-json-viewer" data-view="tree"><div class="mdp-json-toolbar">"#,
    );
    html.push_str(r#"<div class="mdp-json-seg" role="group">"#);
    html.push_str(r#"<button type="button" class="mdp-json-btn active" data-json-action="tree" aria-pressed="true">Tree</button>"#);
    html.push_str(r#"<button type="button" class="mdp-json-btn" data-json-action="raw" aria-pressed="false">Raw</button>"#);
    html.push_str("</div>");
    if has_collapsible {
        html.push_str(r#"<div class="mdp-json-actions">"#);
        html.push_str(
            r#"<button type="button" class="mdp-json-btn" data-json-action="expand">Expand all</button>"#,
        );
        html.push_str(
            r#"<button type="button" class="mdp-json-btn" data-json-action="collapse">Collapse all</button>"#,
        );
        html.push_str("</div>");
    }
    html.push_str(r#"<span class="mdp-json-meta">"#);
    html.push_str(&html_escape_text(&summary));
    html.push_str(r#"</span></div><div class="mdp-json-tree">"#);
    push_json_node(&mut html, None, &value, 0);
    html.push_str(r#"</div><div class="mdp-json-raw">"#);
    html.push_str(&txt_to_html(raw));
    html.push_str("</div></div>");
    html
}

fn count_json_nodes(value: &serde_json::Value, limit: usize) -> usize {
    let mut count = 1;
    if count >= limit {
        return count;
    }
    match value {
        serde_json::Value::Array(items) => {
            for item in items {
                count += count_json_nodes(item, limit.saturating_sub(count));
                if count >= limit {
                    return limit;
                }
            }
        }
        serde_json::Value::Object(map) => {
            for val in map.values() {
                count += count_json_nodes(val, limit.saturating_sub(count));
                if count >= limit {
                    return limit;
                }
            }
        }
        _ => {}
    }
    count
}

fn push_json_key(out: &mut String, key: Option<&str>) {
    let Some(name) = key else {
        return;
    };
    let quoted = serde_json::to_string(name).unwrap_or_else(|_| format!(r#""{name}""#));
    out.push_str(r#"<span class="jt-key">"#);
    out.push_str(&html_escape_text(&quoted));
    out.push_str(r#"</span><span class="jt-punct">: </span>"#);
}

fn push_json_node(out: &mut String, key: Option<&str>, value: &serde_json::Value, depth: usize) {
    match value {
        serde_json::Value::Object(map) if !map.is_empty() => {
            let root_class = if depth == 0 { " jt-root" } else { "" };
            let open_attr = if depth < JSON_DEFAULT_EXPAND_DEPTH {
                " open"
            } else {
                ""
            };
            out.push_str(&format!(
                r#"<details class="jt-node{root_class}"{open_attr}><summary class="jt-summary">"#
            ));
            push_json_key(out, key);
            out.push_str(r#"<span class="jt-punct">{</span><span class="jt-badge">"#);
            out.push_str(&format!(
                "{} {}",
                map.len(),
                if map.len() == 1 { "key" } else { "keys" }
            ));
            out.push_str(r#"</span><span class="jt-punct jt-close-inline">}</span></summary><div class="jt-children">"#);
            for (k, v) in map {
                push_json_node(out, Some(k), v, depth + 1);
            }
            out.push_str(r#"</div><div class="jt-punct jt-close-block">}</div></details>"#);
        }
        serde_json::Value::Array(items) if !items.is_empty() => {
            let root_class = if depth == 0 { " jt-root" } else { "" };
            let open_attr = if depth < JSON_DEFAULT_EXPAND_DEPTH {
                " open"
            } else {
                ""
            };
            out.push_str(&format!(
                r#"<details class="jt-node{root_class}"{open_attr}><summary class="jt-summary">"#
            ));
            push_json_key(out, key);
            out.push_str(r#"<span class="jt-punct">[</span><span class="jt-badge">"#);
            out.push_str(&format!(
                "{} {}",
                items.len(),
                if items.len() == 1 { "item" } else { "items" }
            ));
            out.push_str(r#"</span><span class="jt-punct jt-close-inline">]</span></summary><div class="jt-children">"#);
            for (index, item) in items.iter().enumerate() {
                push_json_array_item(out, index, item, depth + 1);
            }
            out.push_str(r#"</div><div class="jt-punct jt-close-block">]</div></details>"#);
        }
        serde_json::Value::Object(_) => {
            out.push_str(r#"<div class="jt-leaf">"#);
            push_json_key(out, key);
            out.push_str(r#"<span class="jt-punct">{}</span></div>"#);
        }
        serde_json::Value::Array(_) => {
            out.push_str(r#"<div class="jt-leaf">"#);
            push_json_key(out, key);
            out.push_str(r#"<span class="jt-punct">[]</span></div>"#);
        }
        serde_json::Value::String(s) => {
            let quoted = serde_json::to_string(s).unwrap_or_else(|_| format!(r#""{s}""#));
            out.push_str(r#"<div class="jt-leaf">"#);
            push_json_key(out, key);
            out.push_str(r#"<span class="jt-str">"#);
            out.push_str(&html_escape_text(&quoted));
            out.push_str("</span></div>");
        }
        serde_json::Value::Number(n) => {
            out.push_str(r#"<div class="jt-leaf">"#);
            push_json_key(out, key);
            out.push_str(r#"<span class="jt-num">"#);
            out.push_str(&html_escape_text(&n.to_string()));
            out.push_str("</span></div>");
        }
        serde_json::Value::Bool(b) => {
            out.push_str(r#"<div class="jt-leaf">"#);
            push_json_key(out, key);
            out.push_str(r#"<span class="jt-bool">"#);
            out.push_str(if *b { "true" } else { "false" });
            out.push_str("</span></div>");
        }
        serde_json::Value::Null => {
            out.push_str(r#"<div class="jt-leaf">"#);
            push_json_key(out, key);
            out.push_str(r#"<span class="jt-null">null</span></div>"#);
        }
    }
}

fn push_json_array_item(out: &mut String, index: usize, value: &serde_json::Value, depth: usize) {
    match value {
        serde_json::Value::Object(map) if !map.is_empty() => {
            let open_attr = if depth < JSON_DEFAULT_EXPAND_DEPTH {
                " open"
            } else {
                ""
            };
            out.push_str(&format!(
                r#"<details class="jt-node"{open_attr}><summary class="jt-summary"><span class="jt-idx">{index}</span><span class="jt-punct">{{</span><span class="jt-badge">{} {}</span><span class="jt-punct jt-close-inline">}}</span></summary><div class="jt-children">"#,
                map.len(),
                if map.len() == 1 { "key" } else { "keys" }
            ));
            for (k, v) in map {
                push_json_node(out, Some(k), v, depth + 1);
            }
            out.push_str(r#"</div><div class="jt-punct jt-close-block">}</div></details>"#);
        }
        serde_json::Value::Array(items) if !items.is_empty() => {
            let open_attr = if depth < JSON_DEFAULT_EXPAND_DEPTH {
                " open"
            } else {
                ""
            };
            out.push_str(&format!(
                r#"<details class="jt-node"{open_attr}><summary class="jt-summary"><span class="jt-idx">{index}</span><span class="jt-punct">[</span><span class="jt-badge">{} {}</span><span class="jt-punct jt-close-inline">]</span></summary><div class="jt-children">"#,
                items.len(),
                if items.len() == 1 { "item" } else { "items" }
            ));
            for (sub_index, item) in items.iter().enumerate() {
                push_json_array_item(out, sub_index, item, depth + 1);
            }
            out.push_str(r#"</div><div class="jt-punct jt-close-block">]</div></details>"#);
        }
        _ => {
            out.push_str(r#"<div class="jt-leaf jt-arr-leaf"><span class="jt-idx">"#);
            out.push_str(&index.to_string());
            out.push_str("</span>");
            match value {
                serde_json::Value::Object(_) => out.push_str(r#"<span class="jt-punct">{}</span>"#),
                serde_json::Value::Array(_) => out.push_str(r#"<span class="jt-punct">[]</span>"#),
                serde_json::Value::String(s) => {
                    let quoted = serde_json::to_string(s).unwrap_or_else(|_| format!(r#""{s}""#));
                    out.push_str(r#"<span class="jt-str">"#);
                    out.push_str(&html_escape_text(&quoted));
                    out.push_str("</span>");
                }
                serde_json::Value::Number(n) => {
                    out.push_str(r#"<span class="jt-num">"#);
                    out.push_str(&html_escape_text(&n.to_string()));
                    out.push_str("</span>");
                }
                serde_json::Value::Bool(b) => {
                    out.push_str(r#"<span class="jt-bool">"#);
                    out.push_str(if *b { "true" } else { "false" });
                    out.push_str("</span>");
                }
                serde_json::Value::Null => out.push_str(r#"<span class="jt-null">null</span>"#),
            }
            out.push_str("</div>");
        }
    }
}

/// 超过 1 MiB 或 5000 行的表格直接回退纯文本分块渲染，避免生成过重 DOM
const CSV_MAX_BYTES: usize = 1024 * 1024;
const CSV_MAX_ROWS: usize = 5_000;

/// RFC 4180 分隔符解析：支持引号字段、`""` 转义、字段内换行与 `\r\n` 行尾；超出上限返回 None
fn parse_delimited_rows(raw: &str, delimiter: char, max_rows: usize) -> Option<Vec<Vec<String>>> {
    let input = raw.strip_prefix('\u{FEFF}').unwrap_or(raw);
    let mut rows = Vec::new();
    let mut row = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut field_started = false;
    let mut chars = input.chars().peekable();

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    in_quotes = false;
                }
            } else if ch == '\r' {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                }
                field.push('\n');
            } else {
                field.push(ch);
            }
            continue;
        }

        if !field_started && ch == '"' {
            in_quotes = true;
            field_started = true;
            continue;
        }
        if ch == delimiter {
            row.push(std::mem::take(&mut field));
            field_started = false;
            continue;
        }
        if ch == '\r' || ch == '\n' {
            if ch == '\r' && chars.peek() == Some(&'\n') {
                chars.next();
            }
            if field_started || !row.is_empty() {
                if rows.len() >= max_rows {
                    return None;
                }
                row.push(std::mem::take(&mut field));
                field_started = false;
                rows.push(std::mem::take(&mut row));
            }
            continue;
        }
        field.push(ch);
        field_started = true;
    }

    if field_started || !row.is_empty() {
        if rows.len() >= max_rows {
            return None;
        }
        row.push(field);
        rows.push(row);
    }

    Some(rows)
}

/// CSV/TSV 预览：合法且在阈值内输出表格 + 源码切换视图，空文件或超大文件退回纯文本
pub(crate) fn csv_to_html(raw: &str, is_tsv: bool) -> String {
    if raw.len() > CSV_MAX_BYTES || raw.trim().is_empty() {
        return txt_to_html(raw);
    }
    let delimiter = if is_tsv { '\t' } else { ',' };
    let Some(rows) = parse_delimited_rows(raw, delimiter, CSV_MAX_ROWS) else {
        return txt_to_html(raw);
    };
    let col_count = rows.iter().map(Vec::len).max().unwrap_or(0);
    if rows.is_empty() || col_count == 0 {
        return txt_to_html(raw);
    }

    let kind = if is_tsv { "TSV" } else { "CSV" };
    let data_rows = rows.len().saturating_sub(1);
    let summary = format!(
        "{kind} · {data_rows} {} × {col_count} {}",
        if data_rows == 1 { "row" } else { "rows" },
        if col_count == 1 { "col" } else { "cols" }
    );

    let mut html = String::with_capacity(raw.len() * 2 + 512);
    html.push_str(r#"<div class="mdp-csv-viewer" data-view="table"><div class="mdp-csv-toolbar">"#);
    html.push_str(r#"<div class="mdp-csv-seg" role="group">"#);
    html.push_str(r#"<button type="button" class="mdp-csv-btn active" data-csv-action="table" aria-pressed="true">Table</button>"#);
    html.push_str(r#"<button type="button" class="mdp-csv-btn" data-csv-action="raw" aria-pressed="false">Raw</button>"#);
    html.push_str(r#"</div><span class="mdp-csv-meta">"#);
    html.push_str(&html_escape_text(&summary));
    html.push_str(
        r#"</span></div><div class="mdp-csv-table"><div class="mdp-table-wrap"><table><thead><tr>"#,
    );
    for col in 0..col_count {
        let cell = rows[0].get(col).map(String::as_str).unwrap_or("");
        html.push_str("<th>");
        html.push_str(&html_escape_text(cell));
        html.push_str("</th>");
    }
    html.push_str("</tr></thead><tbody>");
    for row in &rows[1..] {
        html.push_str("<tr>");
        for col in 0..col_count {
            let cell = row.get(col).map(String::as_str).unwrap_or("");
            html.push_str("<td>");
            html.push_str(&html_escape_text(cell));
            html.push_str("</td>");
        }
        html.push_str("</tr>");
    }
    html.push_str(r#"</tbody></table></div></div><div class="mdp-csv-raw">"#);
    html.push_str(&txt_to_html(raw));
    html.push_str("</div></div>");
    html
}
