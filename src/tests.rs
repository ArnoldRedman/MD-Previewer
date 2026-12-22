// 单元测试：覆盖编码、Markdown 渲染、侧栏与 IPC 解析
use super::*;
use crate::document::{
    decode_utf16, document_to_html, encode_document, read_document_to_string,
    read_document_with_encoding, save_as_target_path, save_document_text,
    self_write_still_matches_disk, should_protect_external_change, write_document_bytes,
    SelfWriteRecord, LARGE_MARKDOWN_LIMIT,
};
use std::sync::Mutex;
// Windows 专用：代码页转换只在 Windows 上有实现
#[cfg(target_os = "windows")]
use crate::document::decode_windows_codepage;
use crate::finder::{create_finder_file, normalize_new_markdown_path};
use crate::i18n::{Lang, Strings};
use crate::ipc::{parse_finder_action, parse_ipc_message, FinderAction, IpcMessage, TabAction};
use crate::markdown::{
    enhance_flags_for, md_to_html, md_to_html_with_base, txt_to_html, EnhanceFlags,
};
use crate::page::{build_page, build_page_with_encoding, empty_preview_html, startup_page};
use crate::paths::{
    is_csv_document, is_json_document, is_listed_document, is_markdown_document,
    is_supported_document, is_tsv_document, local_document_path_from_url,
    supported_dialog_extensions,
};
use crate::platform::linux_webkit_compat_env;
use crate::reading::ReadingPositions;
use crate::sanitize::is_safe_url;
use crate::session::{normalize_path, strip_verbatim_prefix};
use crate::sidebar::{
    author_doc, folder_documents, natural_cmp, new_sidebar_file_path, quick_open_json,
    sidebar_json, sidebar_tree_json, strip_chapter_prefix, validate_entry_name,
};
use crate::structured::{csv_to_html, json_to_html};
use crate::updater;
use crate::watch::{event_should_reload_file, watch_scope_for_file};
use crate::webview::{is_script_bearing_url, navigation_decision, Navigation};
use notify::{Event, EventKind};
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub(crate) fn temp_test_dir(name: &str) -> PathBuf {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!(
        "md-previewer-{name}-{}-{unique}",
        std::process::id()
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
pub(crate) fn chapter_numbering_is_stripped_without_hurting_ordinary_titles() {
    assert_eq!(strip_chapter_prefix("第二章 一只行李箱"), "一只行李箱");
    assert_eq!(strip_chapter_prefix("第32章 什么什么"), "什么什么");
    assert_eq!(strip_chapter_prefix("第一百二十三章：归途"), "归途");
    assert_eq!(strip_chapter_prefix("32、什么什么"), "什么什么");
    // 整行只有序号时保持原样，否则复制出来是空串
    assert_eq!(strip_chapter_prefix("第二章"), "第二章");
    // 这两个开头像序号但不是，不能误伤
    assert_eq!(strip_chapter_prefix("2023年的夏天"), "2023年的夏天");
    assert_eq!(strip_chapter_prefix("第一人称叙事"), "第一人称叙事");
}

#[test]
pub(crate) fn author_doc_reads_the_chapter_heading_as_plain_text() {
    let raw = "## 第二章 一只行李箱\r\n\r\n雨没有停的意思。\r\n";

    let doc = author_doc(raw);

    assert_eq!(doc.title_line, "第二章 一只行李箱");
    assert_eq!(doc.title, "一只行李箱");
}

#[test]
pub(crate) fn author_doc_strips_inline_markdown_from_the_heading() {
    // 标题里写了行内语法时，复制出来的要和屏幕上一致，不带星号和反引号
    let doc = author_doc("## 第二章 **一只**`行李`箱\n\n正文");

    assert_eq!(doc.title_line, "第二章 一只行李箱");
    assert_eq!(doc.title, "一只行李箱");
}

#[test]
pub(crate) fn author_doc_without_a_heading_reports_no_title() {
    let doc = author_doc("\n只有正文，没有标题。\n");

    assert!(doc.title_line.is_empty());
    assert!(doc.title.is_empty());
}

#[test]
pub(crate) fn is_markdown_document_matches_markdown_extensions_case_insensitively() {
    assert!(is_markdown_document(Path::new("readme.md")));
    assert!(is_markdown_document(Path::new("SPEC.MARKDOWN")));
    assert!(is_markdown_document(Path::new("/path/to/notes.Mkd")));
    assert!(!is_markdown_document(Path::new("note.txt")));
    assert!(!is_markdown_document(Path::new("config.toml")));
    assert!(!is_markdown_document(Path::new("no_extension")));
}

#[test]
pub(crate) fn any_text_file_opens_as_plain_text_but_binaries_are_rejected() {
    let dir = temp_test_dir("open-any-text");
    let toml = dir.join("Cargo.toml");
    let no_extension = dir.join("Dockerfile");
    let utf16 = dir.join("notes.dat");
    let binary = dir.join("image.png");
    let empty = dir.join("empty.log");
    fs::write(&toml, "[package]\nname = \"x\"\n").unwrap();
    fs::write(&no_extension, "FROM scratch\n").unwrap();
    fs::write(
        &utf16,
        encode_document("宽字符", "UTF-16 LE").unwrap().bytes,
    )
    .unwrap();
    fs::write(&binary, [0x89, b'P', b'N', b'G', 0, 0, 0, 13]).unwrap();
    fs::write(&empty, b"").unwrap();

    assert!(is_supported_document(&toml));
    assert!(is_supported_document(&no_extension));
    assert!(is_supported_document(&utf16));
    assert!(is_supported_document(&empty));
    assert!(!is_supported_document(&binary));
    assert!(!is_supported_document(&dir));

    let (html, flags, base_href, _degraded) =
        document_to_html(&toml, "[package]\nname = \"x\"\n", false);
    assert!(html.starts_with(r#"<div class="mdp-plain-text">"#));
    assert!(!flags.math && !flags.mermaid);
    assert!(base_href.is_none());
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn listed_documents_and_dialog_filters_use_the_text_extension_list() {
    assert!(is_listed_document(Path::new("a.json")));
    assert!(is_listed_document(Path::new("b.TOML")));
    assert!(is_listed_document(Path::new("c.md")));
    assert!(is_listed_document(Path::new("msg_shop.proto")));
    assert!(is_listed_document(Path::new("MSG_ITEM.PROTO")));
    assert!(!is_listed_document(Path::new("d.png")));
    assert!(!is_listed_document(Path::new("Dockerfile")));

    let supported = supported_dialog_extensions();
    assert_eq!(supported[0], "md");
    assert!(supported.contains(&"txt"));
    assert!(supported.contains(&"json"));
    assert!(supported.contains(&"toml"));
    assert!(supported.contains(&"proto"));
}

#[test]
pub(crate) fn raw_html_scripts_and_event_handlers_are_stripped() {
    let html = md_to_html(
        "<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<a href=\"javascript:alert(1)\">x</a>",
    );
    assert!(!html.contains("<script"));
    assert!(!html.contains("alert(1)"));
    assert!(html.contains("<img src=\"x\">"));
    assert!(!html.contains("onerror"));
    assert!(html.contains("<a>x</a>"));
    assert!(!html.contains("javascript:"));
}

#[test]
pub(crate) fn raw_html_split_across_lines_is_joined_before_filtering() {
    let html = md_to_html("<img\nsrc=x\nonerror=alert(1)>");
    assert!(html.contains("<img src=\"x\">"));
    assert!(!html.contains("onerror"));
}

#[test]
pub(crate) fn unterminated_raw_tags_are_escaped() {
    let html = md_to_html("<div class=\"a\n\nonclick=alert(1)>text");
    assert!(!html.contains("<div"));
    assert!(html.contains("&lt;div"));
    assert!(!html.contains("onclick=alert(1)>"));
}

#[test]
pub(crate) fn harmless_raw_html_survives_filtering() {
    let html = md_to_html(
        "<details>\n<summary>More</summary>\n\nBody <kbd>Ctrl</kbd> <a href=\"https://x.y/?a=1&amp;b=2\" title=\"t\">link</a>\n\n</details>",
    );
    assert!(html.contains("<details>"));
    assert!(html.contains("<summary>More</summary>"));
    assert!(html.contains("<kbd>Ctrl</kbd>"));
    assert!(html.contains(r#"<a href="https://x.y/?a=1&amp;b=2" title="t">link</a>"#));
    assert!(html.contains("</details>"));
}

#[test]
pub(crate) fn raw_html_rejects_entity_schemes_data_attributes_style_and_svg() {
    let html = md_to_html(
        "<a href=\"&#106;avascript:alert(1)\">a</a> <a href=\"java&Tab;script:alert(1)\">b</a>\n\n<div data-tab-id=\"1\" class=\"x\">c</div>\n\n<style>body{display:none}</style>\n\n<!-- hidden -->\n\n<svg onload=alert(1)><circle r=1/></svg>",
    );
    assert!(!html.contains("href"));
    assert!(html.contains(r#"<div class="x">c</div>"#));
    assert!(!html.contains("data-tab-id"));
    assert!(!html.contains("<style"));
    assert!(!html.contains("display:none"));
    assert!(!html.contains("hidden"));
    assert!(!html.contains("<svg"));
    assert!(!html.contains("onload"));
}

#[test]
pub(crate) fn safe_url_check_covers_schemes_and_obfuscation() {
    assert!(is_safe_url("https://example.com/a?b=1&c=2"));
    assert!(is_safe_url("./docs/readme.md"));
    assert!(is_safe_url("#section"));
    assert!(is_safe_url("data:image/png;base64,AAAA"));
    assert!(!is_safe_url("data:image/svg+xml,<svg/>"));
    assert!(!is_safe_url("javascript:alert(1)"));
    assert!(!is_safe_url("JaVaScRiPt:alert(1)"));
    assert!(!is_safe_url("java\tscript:alert(1)"));
    assert!(!is_safe_url("java&Tab;script:alert(1)"));
    assert!(!is_safe_url("&#106;avascript:alert(1)"));
    assert!(!is_safe_url("data:text/html,<script>"));
    assert!(is_script_bearing_url(" DATA:text/html,x"));
    assert!(is_script_bearing_url("blob:null/abc"));
    assert!(!is_script_bearing_url("https://example.com"));
}

#[test]
pub(crate) fn navigation_allows_only_the_first_data_url_and_routes_the_rest() {
    let mut loaded = false;
    // 首屏就是一次 data: 导航，拦掉它就是白屏
    assert_eq!(
        navigation_decision("data:text/html;charset=utf-8;base64,PGh0bWw+", &mut loaded),
        Navigation::Allow
    );
    assert!(loaded);
    assert_eq!(
        navigation_decision("data:text/html,<script>", &mut loaded),
        Navigation::Block
    );
    assert_eq!(
        navigation_decision("javascript:alert(1)", &mut loaded),
        Navigation::Block
    );
    assert_eq!(
        navigation_decision("blob:null/abc", &mut loaded),
        Navigation::Block
    );
    assert_eq!(
        navigation_decision("https://example.com", &mut loaded),
        Navigation::OpenExternally
    );
    assert_eq!(
        navigation_decision("mailto:a@b.c", &mut loaded),
        Navigation::OpenExternally
    );
    assert_eq!(
        navigation_decision("file:///nowhere/missing.md", &mut loaded),
        Navigation::Block
    );
    assert_eq!(
        navigation_decision("about:blank", &mut loaded),
        Navigation::Allow
    );

    let dir = temp_test_dir("navigation");
    let doc = dir.join("doc.md");
    fs::write(&doc, "# doc").unwrap();
    let url = url::Url::from_file_path(&doc).unwrap().to_string();
    assert_eq!(
        navigation_decision(&url, &mut loaded),
        Navigation::OpenDocument(strip_verbatim_prefix(fs::canonicalize(&doc).unwrap()))
    );
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn utf8_bom_with_invalid_body_still_reports_bom_encoding() {
    let dir = temp_test_dir("bom-invalid");
    let path = dir.join("bad.md");
    fs::write(&path, [0xEF, 0xBB, 0xBF, b'a', 0xFF, b'b']).unwrap();
    let (text, encoding) = read_document_with_encoding(&path, None).unwrap();
    assert_eq!(encoding, "UTF-8 BOM");
    assert_eq!(text, "a\u{FFFD}b");
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn utf16_with_trailing_stray_byte_decodes_the_complete_units() {
    let dir = temp_test_dir("utf16-odd");
    let path = dir.join("odd.txt");
    fs::write(&path, [0xFF, 0xFE, b'h', 0, b'i', 0, 0x41]).unwrap();
    let (text, encoding) = read_document_with_encoding(&path, None).unwrap();
    assert_eq!(encoding, "UTF-16 LE");
    assert_eq!(text, "hi");
    assert_eq!(decode_utf16(&[0x00, 0x41, 0xD8, 0x00], true), "A\u{FFFD}");
    let _ = fs::remove_dir_all(dir);
}

#[cfg(target_os = "windows")]
#[test]
pub(crate) fn strict_codepage_detection_rejects_invalid_gbk() {
    // UTF-8 的“中”是 E4 B8 AD，末尾的 AD 是没有尾字节的 GBK 首字节，严格模式必须拒绝
    assert!(decode_windows_codepage("中".as_bytes(), 936, true).is_none());
    assert!(decode_windows_codepage("中".as_bytes(), 936, false).is_some());
    assert_eq!(
        decode_windows_codepage(&[0xD6, 0xD0], 936, true).as_deref(),
        Some("中")
    );
}

#[test]
pub(crate) fn txt_document_preserves_newlines_and_escapes_html() {
    let raw = "# Title\n\nLine 1 <tag> & more\nLine 2 *not bold*\n| table | col |\n";
    let path = Path::new("test.txt");
    let (html, flags, base_href, _degraded) = document_to_html(path, raw, false);

    assert!(html.starts_with(r#"<div class="mdp-plain-text">"#));
    assert!(html.ends_with("</div>"));
    assert!(html.contains("&lt;tag&gt; &amp; more"));
    assert!(html.contains("# Title\n\nLine 1"));
    assert!(html.contains("Line 2 *not bold*\n| table | col |"));
    assert!(!html.contains("<h1>"));
    assert!(!html.contains("<em>"));
    assert!(!html.contains("<table>"));
    assert!(!flags.math);
    assert!(!flags.mermaid);
    assert!(base_href.is_none());
}

#[test]
pub(crate) fn document_to_html_disables_enhancers_for_txt() {
    let raw = "Math: $$E=mc^2$$\nMermaid:\n```mermaid\ngraph TD\nA-->B\n```\n";
    let (html, flags, _, _) = document_to_html(Path::new("notes.txt"), raw, false);

    assert!(!flags.math);
    assert!(!flags.mermaid);
    assert!(!html.contains("<svg"));
    assert!(html.contains("$$E=mc^2$$"));
    assert!(html.contains("```mermaid"));
}

#[test]
pub(crate) fn gzipped_assets_inflate_back_to_the_originals() {
    // 三个大资源由 build.rs 压成 gzip 再内嵌，exe 里存的是压缩体；
    // 解压结果必须和仓库里的原文逐字节一致，否则页面会拿到半截脚本
    assert_eq!(
        crate::assets::hljs_js(),
        include_str!("../assets/hljs/highlight.min.js")
    );
    assert_eq!(
        crate::assets::katex_js(),
        include_str!("../assets/katex/katex.min.js")
    );
    assert_eq!(
        crate::assets::mermaid_js(),
        include_str!("../assets/mermaid/mermaid.min.js")
    );
}

#[test]
pub(crate) fn release_notes_render_with_document_renderer() {
    // 更新弹窗的发布说明走 md_to_html：加粗、行内代码要变成标签；
    // 标题会带 id，前端负责去掉，避免与正文锚点重名
    let html = md_to_html("## 1.3.2 Notes\n- Fixed **something** in `main.rs`\n");

    assert!(html.contains("<h2 id=\""));
    assert!(html.contains("1.3.2 Notes</h2>"));
    assert!(html.contains("<li>Fixed <strong>something</strong> in <code>main.rs</code></li>"));
    assert!(!html.contains("**"));
}

#[test]
pub(crate) fn manual_check_sample_still_exercises_what_it_claims() {
    // samples/manual-check.md 是给人手动过功能用的样例，同时兼做渲染压力样例。
    // 它容易被当成普通文档改掉，这里钉住它必须盖住的东西
    let md = include_str!("../samples/manual-check.md");
    let flags = enhance_flags_for(md);
    assert!(flags.math, "样例里要保留行内和块级公式");
    assert!(flags.mermaid, "样例里要保留 mermaid 代码块");

    let html = md_to_html(md);
    // 取词那段靠同一个词在一条文本里出现多次，删了就测不出"其它出现位置"
    assert!(
        html.matches("sidebarWidth").count() >= 4,
        "样例要保持 sidebarWidth 至少 4 次出现"
    );
    assert!(html.contains("<table>"), "样例要保留宽表");
    assert!(html.contains("mdp-mark"), "样例要保留 ==高亮== 语法");
    assert!(
        html.contains("class=\"mermaid\"") || html.contains("<code class=\"language-mermaid\"")
    );
}

#[test]
pub(crate) fn author_doc_skips_hashes_that_are_not_headings() {
    let doc = author_doc("#不是标题，井号后面没空格\n\n## 第一章 开始\n\n正文");

    assert_eq!(doc.title_line, "第一章 开始");
    assert_eq!(doc.title, "开始");
}

#[test]
pub(crate) fn folder_documents_lists_sorted_siblings_and_skips_other_entries() {
    let dir = temp_test_dir("folder-list");
    for name in [
        "beta.md",
        "Alpha.markdown",
        "gamma.txt",
        "config.json",
        "settings.toml",
        "notes.pdf",
        "readme",
    ] {
        fs::write(dir.join(name), "x").unwrap();
    }
    fs::create_dir_all(dir.join("nested.md")).unwrap();

    let files = folder_documents(Some(&dir.join("beta.md")));

    let names = files
        .iter()
        .map(|path| path.file_name().unwrap().to_string_lossy().to_string())
        .collect::<Vec<_>>();
    assert_eq!(
        names,
        vec![
            "Alpha.markdown",
            "beta.md",
            "config.json",
            "gamma.txt",
            "settings.toml"
        ]
    );
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn folder_documents_is_empty_without_an_active_document() {
    assert!(folder_documents(None).is_empty());
}

#[test]
pub(crate) fn sidebar_json_marks_the_active_document_and_carries_recent_directories() {
    let dir = temp_test_dir("sidebar-json");
    let active = dir.join("active.md");
    let other = dir.join("other.md");
    fs::write(&active, "# active").unwrap();
    fs::write(&other, "# other").unwrap();
    let mut session = DocumentSession::default();
    session.open(active.clone(), false);

    let json: serde_json::Value =
        serde_json::from_str(&sidebar_json(&session, &[other.clone()])).unwrap();

    let folder = json["folder"].as_array().unwrap();
    assert_eq!(folder.len(), 2);
    let active_entries = folder
        .iter()
        .filter(|entry| entry["active"] == serde_json::json!(true))
        .collect::<Vec<_>>();
    assert_eq!(active_entries.len(), 1);
    assert_eq!(active_entries[0]["name"], serde_json::json!("active.md"));
    let recent = json["recent"].as_array().unwrap();
    assert_eq!(recent[0]["name"], serde_json::json!("other.md"));
    assert_eq!(recent[0]["active"], serde_json::json!(false));
    // 目录列只保留目录名，不是整条路径
    let shown_dir = recent[0]["dir"].as_str().unwrap();
    assert_eq!(shown_dir, dir.file_name().unwrap().to_string_lossy());
    assert!(!shown_dir.contains(std::path::MAIN_SEPARATOR));
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn folder_documents_uses_natural_sort_for_chapters() {
    let dir = temp_test_dir("natural-sort");
    for name in [
        "第 10 章.md",
        "第 2 章.md",
        "第 1 章.md",
        "ch10.md",
        "ch2.md",
    ] {
        fs::write(dir.join(name), "x").unwrap();
    }
    let files = folder_documents(Some(&dir.join("第 1 章.md")));
    let names = files
        .iter()
        .map(|p| p.file_name().unwrap().to_string_lossy().to_string())
        .collect::<Vec<_>>();
    assert_eq!(
        names,
        vec![
            "ch2.md",
            "ch10.md",
            "第 1 章.md",
            "第 2 章.md",
            "第 10 章.md"
        ]
    );
    assert_eq!(
        natural_cmp("第 2 章.md", "第 10 章.md"),
        std::cmp::Ordering::Less
    );
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn sidebar_tree_json_lazily_expands_directories_and_skips_ignored() {
    let dir = temp_test_dir("sidebar-tree");
    let ch_dir = dir.join("章节");
    let outline_dir = dir.join("大纲");
    fs::create_dir_all(&ch_dir).unwrap();
    fs::create_dir_all(&outline_dir).unwrap();
    fs::create_dir_all(dir.join(".git")).unwrap();
    fs::create_dir_all(dir.join("node_modules")).unwrap();
    fs::write(dir.join(".git").join("HEAD.md"), "x").unwrap();
    fs::write(dir.join("node_modules").join("pkg.md"), "x").unwrap();
    fs::write(dir.join("说明.md"), "root").unwrap();
    fs::write(ch_dir.join("第 10 章.md"), "10").unwrap();
    fs::write(ch_dir.join("第 2 章.md"), "2").unwrap();
    fs::write(outline_dir.join("总纲.md"), "o").unwrap();

    let mut session = DocumentSession::default();
    session.open(ch_dir.join("第 2 章.md"), false);
    let root = normalize_path(dir.clone());

    let collapsed: serde_json::Value = serde_json::from_str(&sidebar_tree_json(
        &session,
        &[],
        Some(&root),
        &HashSet::new(),
    ))
    .unwrap();
    assert_eq!(collapsed["canGoUp"], serde_json::json!(true));
    let items = collapsed["folder"].as_array().unwrap();
    let names: Vec<&str> = items.iter().map(|i| i["name"].as_str().unwrap()).collect();
    assert_eq!(names, vec!["大纲", "章节", "说明.md"]);
    assert_eq!(items[0]["kind"], serde_json::json!("dir"));
    assert_eq!(items[2]["kind"], serde_json::json!("file"));

    let mut expanded_set = HashSet::new();
    expanded_set.insert(normalize_path(ch_dir));
    let expanded: serde_json::Value = serde_json::from_str(&sidebar_tree_json(
        &session,
        &[],
        Some(&root),
        &expanded_set,
    ))
    .unwrap();
    let exp_items = expanded["folder"].as_array().unwrap();
    let exp_pairs: Vec<(&str, u64)> = exp_items
        .iter()
        .map(|i| (i["name"].as_str().unwrap(), i["depth"].as_u64().unwrap()))
        .collect();
    assert_eq!(
        exp_pairs,
        vec![
            ("大纲", 0),
            ("章节", 0),
            ("第 2 章.md", 1),
            ("第 10 章.md", 1),
            ("说明.md", 0),
        ]
    );
    assert_eq!(exp_items[2]["active"], serde_json::json!(true));
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn sidebar_and_quick_open_include_proto_and_opened_custom_extensions() {
    let dir = temp_test_dir("sidebar-custom-ext");
    let nested = dir.join("object");
    fs::create_dir_all(&nested).unwrap();

    let proto_a = dir.join("msg_shop.proto");
    let proto_b = nested.join("backpack.proto");
    let json_doc = dir.join("error_code.json");
    let custom_a = dir.join("schema.custom");
    let custom_b = dir.join("OTHER.CUSTOM");
    let custom_nested = nested.join("nested.custom");
    let extless_open = dir.join("Dockerfile");
    let extless_other = dir.join("binary_tool");
    let binary = dir.join("icon.png");

    for (path, content) in [
        (&proto_a, "syntax = \"proto3\";\n"),
        (&proto_b, "syntax = \"proto3\";\n"),
        (&json_doc, "{}\n"),
        (&custom_a, "custom = 1\n"),
        (&custom_b, "custom = 2\n"),
        (&custom_nested, "custom = 3\n"),
        (&extless_open, "FROM scratch\n"),
        (&extless_other, "other"),
    ] {
        fs::write(path, content).unwrap();
    }
    fs::write(&binary, [0x89, b'P', b'N', b'G', 0, 0, 0, 13]).unwrap();

    // 1. 打开 .proto 时，当前目录与子目录能列出 .proto 与已知文本文件，忽略二进制与无关无后缀文件
    let mut proto_session = DocumentSession::default();
    proto_session.open(proto_a.clone(), false);
    let mut expanded = HashSet::new();
    expanded.insert(normalize_path(nested.clone()));
    let proto_tree: serde_json::Value =
        serde_json::from_str(&sidebar_tree_json(&proto_session, &[], None, &expanded)).unwrap();
    let proto_names: Vec<&str> = proto_tree["folder"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["name"].as_str().unwrap())
        .collect();
    assert_eq!(
        proto_names,
        vec![
            "object",
            "backpack.proto",
            "error_code.json",
            "msg_shop.proto"
        ]
    );
    let active_proto = proto_tree["folder"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["name"] == "msg_shop.proto")
        .unwrap();
    assert_eq!(active_proto["active"], serde_json::json!(true));

    // 2. 打开不在默认扩展名表里的自定义文本格式时，同扩展名文件（含大小写与子目录）同样进入侧栏和快速打开
    let mut custom_session = DocumentSession::default();
    custom_session.open(custom_a.clone(), false);
    let custom_tree: serde_json::Value =
        serde_json::from_str(&sidebar_tree_json(&custom_session, &[], None, &expanded)).unwrap();
    let custom_names: Vec<&str> = custom_tree["folder"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["name"].as_str().unwrap())
        .collect();
    assert!(custom_names.contains(&"schema.custom"));
    assert!(custom_names.contains(&"OTHER.CUSTOM"));
    assert!(custom_names.contains(&"nested.custom"));
    assert!(custom_names.contains(&"msg_shop.proto"));
    assert!(!custom_names.contains(&"icon.png"));
    assert!(!custom_names.contains(&"Dockerfile"));
    assert!(!custom_names.contains(&"binary_tool"));

    let sibling_names: Vec<String> = folder_documents(Some(&custom_a))
        .iter()
        .map(|path| path.file_name().unwrap().to_string_lossy().to_string())
        .collect();
    assert!(sibling_names.contains(&"schema.custom".to_string()));
    assert!(sibling_names.contains(&"OTHER.CUSTOM".to_string()));
    assert!(!sibling_names.contains(&"icon.png".to_string()));

    let quick_items: Vec<serde_json::Value> =
        serde_json::from_str(&quick_open_json(&custom_session, &[], None)).unwrap();
    let quick_names: Vec<&str> = quick_items
        .iter()
        .map(|item| item["name"].as_str().unwrap())
        .collect();
    assert!(quick_names.contains(&"schema.custom"));
    assert!(quick_names.contains(&"OTHER.CUSTOM"));
    assert!(quick_names.contains(&"nested.custom"));
    assert!(quick_names.contains(&"backpack.proto"));
    assert!(!quick_names.contains(&"icon.png"));

    // 3. 打开无扩展名文本文件时，只显示它本身，不把同目录其他无扩展名文件一起放进来
    let mut extless_session = DocumentSession::default();
    extless_session.open(extless_open.clone(), false);
    let extless_tree: serde_json::Value = serde_json::from_str(&sidebar_tree_json(
        &extless_session,
        &[],
        None,
        &HashSet::new(),
    ))
    .unwrap();
    let extless_names: Vec<&str> = extless_tree["folder"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["name"].as_str().unwrap())
        .collect();
    assert!(extless_names.contains(&"Dockerfile"));
    assert!(!extless_names.contains(&"binary_tool"));
    let active_extless = extless_tree["folder"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["name"] == "Dockerfile")
        .unwrap();
    assert_eq!(active_extless["active"], serde_json::json!(true));

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn validate_entry_name_and_new_file_path() {
    assert_eq!(validate_entry_name("  第 3 章  "), Ok("第 3 章"));
    assert!(validate_entry_name("").is_err());
    assert!(validate_entry_name("..").is_err());
    assert!(validate_entry_name("a/b").is_err());
    assert!(validate_entry_name("a\\b").is_err());
    assert!(validate_entry_name("bad:name").is_err());
    assert!(validate_entry_name("dot.").is_err());

    let dir = Path::new("D:/book");
    assert_eq!(
        new_sidebar_file_path(dir, "第 3 章"),
        dir.join("第 3 章.md")
    );
    assert_eq!(
        new_sidebar_file_path(dir, "notes.txt"),
        dir.join("notes.txt")
    );
}

#[test]
pub(crate) fn dollar_math_is_protected_from_markdown_escapes() {
    let html = md_to_html(r"$\{x\}$");

    assert!(html.contains(r#"<span class="math math-inline">\{x\}</span>"#));
}

#[test]
pub(crate) fn dollar_math_is_protected_from_markdown_emphasis() {
    let html = md_to_html(r"$\bar{\mu}_{n}$ and $x_{n}$");

    assert!(html.contains(r#"<span class="math math-inline">\bar{\mu}_{n}</span>"#));
    assert!(html.contains(r#"<span class="math math-inline">x_{n}</span>"#));
    assert!(!html.contains("<em>"));
}

#[test]
pub(crate) fn github_alerts_render_as_markdown_alert_blockquotes() {
    let html = md_to_html("> [!IMPORTANT]\n> This is an alert");

    assert!(html.contains(r#"<blockquote class="markdown-alert-important">"#));
    assert!(html.contains("<p>This is an alert</p>"));
    assert!(!html.contains("[!IMPORTANT]"));
}

#[test]
pub(crate) fn double_equals_highlight_renders_mark_without_touching_code() {
    let html = md_to_html("Use ==highlight & tag== here and `==literal==` there.");

    assert!(html.contains(r#"Use <mark class="mdp-mark">highlight &amp; tag</mark> here"#));
    assert!(html.contains("<code>==literal==</code>"));
}

#[test]
pub(crate) fn local_relative_images_are_embedded_from_markdown_directory() {
    let dir = temp_test_dir("local-image");
    let assets = dir.join("assets");
    fs::create_dir_all(&assets).unwrap();
    fs::write(assets.join("pixel.png"), b"abc").unwrap();

    let html = md_to_html_with_base("![pixel](assets/pixel.png)", Some(&dir));

    assert!(html.contains(r#"<img src="data:image/png;base64,YWJj" alt="pixel" />"#));
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn local_relative_images_keep_original_src_when_unreadable() {
    let dir = temp_test_dir("missing-image");

    let html = md_to_html_with_base("![missing](assets/missing.png)", Some(&dir));

    assert!(html.contains(r#"<img src="assets/missing.png" alt="missing" />"#));
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn local_relative_images_embed_parent_directory_paths() {
    let dir = temp_test_dir("parent-image");
    let chapter_dir = dir.join("章节");
    let map_dir = dir.join("大纲").join("设定").join("舆图");
    fs::create_dir_all(&chapter_dir).unwrap();
    fs::create_dir_all(&map_dir).unwrap();
    fs::write(map_dir.join("舆图 1.png"), b"abc").unwrap();
    fs::write(chapter_dir.join("pixel.png"), b"def").unwrap();

    let parent_html =
        md_to_html_with_base("![map](../大纲/设定/舆图/舆图%201.png)", Some(&chapter_dir));
    assert!(parent_html.contains(r#"<img src="data:image/png;base64,YWJj" alt="map" />"#));

    let normalize_html = md_to_html_with_base("![map](assets/../pixel.png)", Some(&chapter_dir));
    assert!(normalize_html.contains(r#"<img src="data:image/png;base64,ZGVm" alt="map" />"#));

    let missing_html = md_to_html_with_base("![missing](../missing.png)", Some(&chapter_dir));
    assert!(missing_html.contains(r#"<img src="../missing.png" alt="missing" />"#));
    assert!(!missing_html.contains("data:image/png"));

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn local_relative_images_reject_absolute_and_root_escaping_paths() {
    let dir = temp_test_dir("reject-image");
    fs::write(dir.join("secret.png"), b"abc").unwrap();

    for (alt, url) in [
        ("abs", "/abs.png"),
        ("encoded-abs", "%2Fabs.png"),
        (
            "escape",
            "../../../../../../../../../../../../../../../../secret.png",
        ),
        ("dotdot", ".."),
    ] {
        let md = format!("![{alt}]({url})");
        let html = md_to_html_with_base(&md, Some(&dir));
        let expected = format!(r#"<img src="{url}" alt="{alt}" />"#);
        assert!(
            html.contains(&expected),
            "unexpected html for {url}: {html}"
        );
        assert!(!html.contains("data:image/png"));
    }

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn yaml_front_matter_keeps_metadata_readable_without_blank_lines() {
    let html =
        md_to_html("---\nname: skill-creator-lite\ndescription: Skill 创建封装工具。\n---\n# Body");

    assert!(html.contains(r#"<aside class="front-matter"><details class="fm-card" open>"#));
    assert!(html.contains(r#"<span class="fm-count">2</span>"#));
    assert!(
        html.contains(r#"<dt class="fm-key">name</dt><dd class="fm-val">skill-creator-lite</dd>"#)
    );
    assert!(html.contains(
        r#"<dt class="fm-key">description</dt><dd class="fm-val">Skill 创建封装工具。</dd>"#
    ));
    assert!(html.contains("<h1 id=\"body\">Body</h1>"));
    assert!(!html.contains("<h2"));
}

#[test]
pub(crate) fn yaml_front_matter_accepts_dots_and_escapes_html() {
    let html = md_to_html("---\ntitle: <script>alert(1)</script>\n...\nParagraph");

    assert!(html.contains(
        r#"<dt class="fm-key">title</dt><dd class="fm-val">&lt;script&gt;alert(1)&lt;/script&gt;</dd>"#
    ));
    assert!(!html.contains("<script>alert(1)</script>"));
    assert!(html.contains("<p>Paragraph</p>"));
}

#[test]
pub(crate) fn yaml_front_matter_renders_tags_booleans_multiline_and_falls_back_when_unstructured() {
    let md = concat!(
        "---\n",
        "topic: \"数字音频: 采样\"\n",
        "reviewed: true\n",
        "draft: false\n",
        "tags: [rust, \"ai, tools\"]\n",
        "aliases:\n",
        "  - 笔记一\n",
        "  - 笔记二\n",
        "empty_field:\n",
        "summary: |\n",
        "  line one\n",
        "  line two\n",
        "---\n",
        "# 正文"
    );
    let html = md_to_html(md);

    assert!(html.contains(r#"<span class="fm-count">7</span>"#));
    assert!(html.contains(r#"<dt class="fm-key">topic</dt><dd class="fm-val">数字音频: 采样</dd>"#));
    assert!(html.contains(r#"<span class="fm-bool fm-bool-true">true</span>"#));
    assert!(html.contains(r#"<span class="fm-bool fm-bool-false">false</span>"#));
    assert!(
        html.contains(r#"<span class="fm-tag">rust</span><span class="fm-tag">ai, tools</span>"#)
    );
    assert!(
        html.contains(r#"<span class="fm-tag">笔记一</span><span class="fm-tag">笔记二</span>"#)
    );
    assert!(html.contains(r#"<span class="fm-empty">—</span>"#));
    assert!(html.contains(r#"<div class="fm-block">line one"#));
    assert!(html.contains("line two</div>"));

    // 非键值内容平滑回退到可折叠的原始块，不丢元数据
    let fallback = md_to_html("---\njust some plain note\n---\n# Heading");
    assert!(fallback.contains(r#"<pre class="fm-raw">just some plain note</pre>"#));
    assert!(fallback.contains(r#"<h1 id="heading">Heading</h1>"#));
}

#[test]
pub(crate) fn json_document_renders_collapsible_tree_syntax_error_and_escapes_html() {
    assert!(is_json_document(Path::new("settings.json")));
    assert!(is_json_document(Path::new("DATA.JSON")));
    assert!(!is_json_document(Path::new("tsconfig.jsonc")));

    let raw = r#"{"app":"MD Previewer","count":3,"ok":true,"empty":null,"nested":{"deep":{"tag":"<b>x</b>"}},"list":[1,{"k":"v"}]}"#;
    let (html, flags, base_href, degraded) = document_to_html(Path::new("app.json"), raw, false);

    assert!(!flags.math && !flags.mermaid);
    assert!(base_href.is_none());
    assert!(!degraded);
    assert!(html.contains(r#"<div class="mdp-json-viewer" data-view="tree">"#));
    assert!(html.contains("Object · 6 keys"));
    // 根与第 1 层默认展开，第 2 层（deep）默认折叠
    assert!(html.contains(r#"<details class="jt-node jt-root" open>"#));
    assert!(html.contains(
        r#"<details class="jt-node"><summary class="jt-summary"><span class="jt-key">"deep"</span>"#
    ));
    assert!(html.contains(r#""&lt;b&gt;x&lt;/b&gt;""#));
    assert!(!html.contains("<b>x</b>"));
    assert!(html.contains(r#"<div class="mdp-json-raw"><div class="mdp-plain-text">"#));

    // 语法错误展示行列提示并保留纯文本源码
    let broken = json_to_html("{\n  \"a\": 1,\n}");
    assert!(broken.contains(r#"<div class="mdp-json-error">"#));
    assert!(broken.contains("line 3"));
    assert!(broken.contains(r#"<div class="mdp-plain-text">"#));

    // 超过节点阈值时回退纯文本，避免生成过重 DOM
    let huge_array = format!("[{}]", vec!["1"; 10_005].join(","));
    let huge_html = json_to_html(&huge_array);
    assert!(huge_html.starts_with(r#"<div class="mdp-plain-text">"#));
    assert!(!huge_html.contains("mdp-json-viewer"));
}

#[test]
pub(crate) fn horizontal_rules_and_setext_headings_are_not_front_matter() {
    let html = md_to_html("Title\n---\n\nParagraph\n\n---");

    assert!(!html.contains(r#"<aside class="front-matter">"#));
    assert!(html.contains(r#"<h2 id="title">Title</h2>"#));
    assert!(html.contains("<hr />"));
}

#[test]
pub(crate) fn file_urls_only_open_existing_supported_documents() {
    let dir = temp_test_dir("document-links");
    let linked = dir.join("含 空格.md");
    let binary = dir.join("page.bin");
    fs::write(&linked, "# Linked").unwrap();
    fs::write(&binary, [0u8, 1, 2]).unwrap();

    let linked_url = url::Url::from_file_path(&linked).unwrap().to_string();
    let binary_url = url::Url::from_file_path(&binary).unwrap().to_string();
    let missing_url = url::Url::from_file_path(dir.join("missing.md"))
        .unwrap()
        .to_string();

    assert_eq!(
        local_document_path_from_url(&format!("{linked_url}#section")),
        Some(strip_verbatim_prefix(fs::canonicalize(&linked).unwrap()))
    );
    assert_eq!(local_document_path_from_url(&binary_url), None);
    assert_eq!(local_document_path_from_url(&missing_url), None);
    assert_eq!(
        local_document_path_from_url("https://example.com/readme.md"),
        None
    );
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn linux_nvidia_compat_env_only_sets_dmabuf_when_unconfigured() {
    assert_eq!(
        linux_webkit_compat_env(None, None, true),
        Some(("WEBKIT_DISABLE_DMABUF_RENDERER", "1"))
    );
    assert_eq!(linux_webkit_compat_env(Some("0"), None, true), None);
    assert_eq!(linux_webkit_compat_env(None, Some("1"), true), None);
    assert_eq!(linux_webkit_compat_env(None, None, false), None);
}

#[test]
pub(crate) fn generated_heading_ids_support_cjk_anchor_links() {
    let html = md_to_html("1. [需求概述](#需求概述)\n\n## 需求概述");

    assert!(html.contains(r##"<a href="#%E9%9C%80%E6%B1%82%E6%A6%82%E8%BF%B0">需求概述</a>"##));
    assert!(html.contains(r#"<h2 id="需求概述">需求概述</h2>"#));
}

#[test]
pub(crate) fn generated_heading_ids_are_unique_and_keep_explicit_ids() {
    let html = md_to_html("## Intro\n## Intro\n## Custom {#fixed}\n## Fixed");

    assert!(html.contains(r#"<h2 id="intro">Intro</h2>"#));
    assert!(html.contains(r#"<h2 id="intro-1">Intro</h2>"#));
    assert!(html.contains(r#"<h2 id="fixed">Custom</h2>"#));
    assert!(html.contains(r#"<h2 id="fixed-1">Fixed</h2>"#));
}

#[test]
pub(crate) fn help_flags_are_recognized() {
    assert!(is_help_arg("-h"));
    assert!(is_help_arg("--help"));
    assert!(!is_help_arg("--edit"));
}

#[test]
pub(crate) fn page_blocks_native_preview_reload_paths() {
    let strings = Strings::for_lang(Lang::En);
    let page = build_page(
        &md_to_html("# Hello"),
        "# Hello",
        None,
        EnhanceFlags::default(),
        &strings,
        false,
    );
    // 断言里写的是 LF + 制表符缩进；Windows 检出（autocrlf）下内嵌资源是 CRLF，先统一再比
    let page = page.replace("\r\n", "\n");

    assert!(page.contains("document.addEventListener('contextmenu'"));
    assert!(page.contains("window.ipc.postMessage('refresh')"));
    assert!(page.contains("id=\"btn-open\""));
    assert!(page.contains("id=\"btn-search\""));
    assert!(page.contains("window.ipc.postMessage('open')"));
    assert!(page.contains("window.__mdPreviewerOpenFile = openFile"));
    assert!(page.contains("window.__mdPreviewerShowFind = showFind"));
    assert!(page.contains("window.__mdPreviewerToggleEdit"));
    assert!(!page.contains("id=\"btn-update\""));
    assert!(!page.contains("check-updates"));
    assert!(page.contains("id=\"btn-update-available\""));
    assert!(page.contains("id=\"btn-check-update\""));
    assert!(page.contains("id=\"update-modal\""));
    assert!(page.contains("Cmd/Ctrl+F"));
    assert!(page.contains("if (!M.isShortcutEnabled('find')) return;"));
    assert!(page.contains("if (M.showFind) M.showFind();"));
    assert!(page.contains("body.editing #btn-open"));
    assert!(page.contains("id=\"topbar\""));
    assert!(page.contains("top: var(--bar-top); z-index: 110;"));
    // 控件行独占一行并吸顶（预览、编辑共用），不再用 float/fixed 浮层压住正文
    assert!(page.contains("#topbar {\n  display: flex; justify-content: space-between"));
    assert!(page.contains(".toolbar { display: flex; gap: 6px; }"));
    assert!(page.contains("body.empty #topbar { display: none; }"));
    assert!(!page.contains("position: fixed; top: var(--chrome-top); right: 12px;"));
    assert!(!page.contains(".toolbar { opacity: 0; pointer-events: none; }"));
    assert!(!page.contains("body.editing .findbar { display: none !important; }"));
    assert!(page.contains("dom.ta.focus({ preventScroll: true })"));
    assert!(page.contains("window.__setEmptyPreview"));
    assert!(page.contains("id=\"tabbar\""));
    assert!(page.contains("window.__setTabs"));
    assert!(page.contains("tab-action:'));") || page.contains("'tab-action:' + action"));
    assert!(page.contains("window.__markSaved"));
    assert!(
        !page.contains("window.ipc.postMessage('save:' + dom.ta.value);\n\t    M.setDirty(false);")
    );
    assert!(page.contains("compositionstart"));
    assert!(page.contains("e.isComposing"));
    assert!(page.contains("focusFindInput"));
    assert!(page.contains("FIND_DEBOUNCE_MS = 300"));
    assert!(page.contains("document.createTreeWalker(dom.previewEl, NodeFilter.SHOW_TEXT"));
    assert!(page.contains("mark.className = 'search-hit'"));
    assert!(page.contains("selectFindHit(state.currentFindHit + (backward ? -1 : 1))"));
    assert!(page.contains("#preview mark.search-hit.current"));
    assert!(page.contains("restoreFindInput(selectionStart, selectionEnd)"));
    assert!(page.contains("dom.findInput.setSelectionRange(selectionStart, selectionEnd)"));
    assert!(page.contains("body.empty #topbar"));
    assert!(page.contains("bindAnchorNavigation"));
    assert!(page.contains("event.target.closest('#preview a[href]')"));
    assert!(page.contains("window.ipc.postMessage('open-local-link:' + resolved)"));
    assert!(page.contains(".markdown-alert-important"));
    assert!(page.contains(".markdown-alert-title"));
    let light_alert = page.find("background: #dafbe1").unwrap();
    let dark_alert = page.rfind("background: #161b22; color: #d4d4d4").unwrap();
    assert!(dark_alert > light_alert);
    assert!(page.contains(".mdp-mark"));
    assert!(!page.contains("Local-first Markdown preview for AI-generated docs"));
}

#[test]
pub(crate) fn page_separates_new_file_from_open_and_debounces_autosave() {
    let strings = Strings::for_lang(Lang::En);
    let page = build_page(
        &md_to_html("# Hello"),
        "# Hello",
        None,
        EnhanceFlags::default(),
        &strings,
        false,
    );

    assert!(page.contains("window.ipc.postMessage('new-file')"));
    assert!(page.contains("dom.tabOpen.addEventListener('click', newFile)"));
    assert!(!page.contains("dom.tabOpen.addEventListener('click', openFile)"));
    assert!(page.contains("AUTOSAVE_DEBOUNCE_MS: 700"));
    assert!(page.contains("pendingAutosaveTimer = setTimeout"));
    assert!(page.contains("window.__markSaved = function(savedRaw)"));
    assert!(page.contains("window.__mdPreviewerResolveExternalChange"));
    assert!(page.contains("'external-change:' + (state.dirty ? 'dirty' : 'clean')"));
    assert!(page.contains("matchesShortcut(e, 'new-file')"));
    assert!(page.contains(r#""new-file":"Ctrl+N""#));
    assert!(page.contains("id=\"doc-stats\""));
    assert!(page.contains("updateDocumentStats"));
    assert!(page.contains("restoreScrollProgress"));
    // 记住阅读位置：工具栏书签按钮 + 滚动上报，换文档时由 Rust 推状态
    assert!(page.contains("id=\"btn-remember\""));
    assert!(page.contains("window.__setRememberPosition"));
    assert!(page.contains("'reading-progress:'"));
    assert!(page.contains("'reading-zoom:' + state.activeTabId"));
    assert!(page.contains("md-previewer-content-zoom-v1"));
    assert!(page.contains("data-setting=\"author-mode\" data-value=\"on\""));
    assert!(page.contains("class=\"settings-help\""));
    assert!(page.contains("window.__setAuthorDoc"));
    assert!(page.contains("data-author-copy"));
    // Ctrl+Tab 切换浮层：浮层本体 + 可单独禁用的快捷键开关
    assert!(page.contains("id=\"tab-switcher\""));
    assert!(page.contains("data-shortcut-toggle=\"switch-tab\""));
    assert!(page.contains("window.__setTabs = function"));
    // 超大 Markdown 降级提示条：文案 + 出口按钮
    assert!(page.contains("id=\"doc-notice\""));
    assert!(page.contains("id=\"doc-notice-action\""));
    assert!(page.contains("'render-markdown-anyway'"));
    assert!(page.contains("id=\"btn-sidebar\""));
    assert!(page.contains("id=\"sidebar-list\""));
    assert!(page.contains("data-sidebar-section=\"folder\""));
    assert!(page.contains("data-sidebar-section=\"recent\""));
    assert!(page.contains("window.__setSidebar"));
    assert!(page.contains("id=\"btn-settings\""));
    assert!(page.contains("data-setting=\"open-mode\" data-value=\"new-window\""));
    assert!(page.contains("data-setting=\"tab-mode\" data-value=\"single\""));
    assert!(page.contains("window.__setSettings"));
    assert!(page.contains(r#"data-setting="theme" data-value="system""#));
    assert!(page.contains(r#"data-setting="theme" data-value="dark""#));
    assert!(page.contains("'theme': settings.theme"));
    assert!(page.contains("id=\"btn-zoom-in\""));
    assert!(page.contains("id=\"btn-zoom-out\""));
    assert!(page.contains("id=\"btn-zoom-reset\""));
}

#[test]
pub(crate) fn closing_the_last_editing_tab_restores_the_empty_preview() {
    let strings = Strings::for_lang(Lang::En);
    let page = build_page(
        &md_to_html("# Hello"),
        "# Hello",
        None,
        EnhanceFlags::default(),
        &strings,
        false,
    );
    // 空白页和缺失页共用 showPlaceholder：退出编辑、复位工具栏按钮、收起所有浮层
    let start = page
        .find("function showPlaceholder(kind, previewHtml)")
        .unwrap();
    let end = page[start..]
        .find("window.__setMissing = function")
        .unwrap()
        + start;
    let handler = &page[start..end];
    assert!(handler.contains("document.body.classList.remove('editing')"));
    assert!(handler.contains("dom.btnToggle.innerHTML = icons.edit"));
    assert!(handler.contains("resetTransientUi();"));
    assert!(handler.contains("showPlaceholder('empty', previewHtml)"));
    assert!(page.contains("window.__setMissing = function(previewHtml) {{ showPlaceholder('missing', previewHtml); }};".replace("{{", "{").replace("}}", "}").as_str()));
}

#[test]
pub(crate) fn new_markdown_path_keeps_markdown_extensions_and_replaces_other_extensions() {
    assert_eq!(
        normalize_new_markdown_path(PathBuf::from("/tmp/plan")),
        PathBuf::from("/tmp/plan.md")
    );
    assert_eq!(
        normalize_new_markdown_path(PathBuf::from("/tmp/plan.markdown")),
        PathBuf::from("/tmp/plan.markdown")
    );
    assert_eq!(
        normalize_new_markdown_path(PathBuf::from("/tmp/plan.txt")),
        PathBuf::from("/tmp/plan.md")
    );
}

#[test]
pub(crate) fn page_expands_multi_column_tables() {
    let strings = Strings::for_lang(Lang::En);
    let page = build_page(
        &md_to_html("| A | B | C | D |\n|---|---|---|---|\n| 1 | 2 | 3 | 4 |"),
        "",
        None,
        EnhanceFlags::default(),
        &strings,
        false,
    );

    assert!(page.contains("mdp-table-wrap"));
    // 宽表容器必须跟正文栏宽度走：用 vw 的话侧栏和编辑分栏会把它顶出窗口右边缘
    let wrap_rule = page
        .split("#preview .mdp-table-wrap {")
        .nth(1)
        .expect("页面里找不到宽表容器规则");
    let wrap_rule = &wrap_rule[..wrap_rule.find('}').expect("宽表容器规则没闭合")];
    assert!(wrap_rule.contains("width: 100%"), "{wrap_rule}");
    assert!(
        !wrap_rule
            .lines()
            .any(|line| line.contains("width:") && line.contains("vw")),
        "宽表容器不能用 vw 算宽度：{wrap_rule}"
    );
    assert!(page.contains("if(window.__enhancePreview)window.__enhancePreview();"));
}

#[test]
pub(crate) fn empty_state_exposes_open_and_recent_files() {
    let strings = Strings::for_lang(Lang::En);
    let recent = vec![PathBuf::from("/tmp/example.md")];
    let html = empty_preview_html(&strings, &recent);

    assert!(html.contains("Open File"));
    assert!(html.contains("Recent"));
    assert!(html.contains("example.md"));
    assert!(html.contains("data-recent-index=\"0\""));
    assert!(html.contains(r#"<div class="empty has-recent">"#));
    assert!(html.contains(r#"<div class="icon">#</div>"#));
    assert!(!html.contains("empty-mark"));

    let page = build_page(&html, "", None, EnhanceFlags::default(), &strings, true);
    assert!(page.contains(".empty.has-recent"));
    assert!(!page.contains(".empty.has-recent .recent { max-height"));
}

#[test]
pub(crate) fn vim_style_target_rewrite_events_reload_current_file() {
    let target = PathBuf::from("/tmp/note.md");
    let ev = Event::new(EventKind::Create(notify::event::CreateKind::File))
        .add_path(PathBuf::from("/tmp/note.md"));

    assert!(event_should_reload_file(&ev, &target));
}

#[test]
pub(crate) fn sibling_file_events_do_not_reload_current_file() {
    let target = PathBuf::from("/tmp/note.md");
    let ev = Event::new(EventKind::Modify(notify::event::ModifyKind::Data(
        notify::event::DataChange::Any,
    )))
    .add_path(PathBuf::from("/tmp/other.md"));

    assert!(!event_should_reload_file(&ev, &target));
}

#[test]
pub(crate) fn self_write_suppression_checks_disk_content_not_only_time() {
    let dir = temp_test_dir("self-write-suppression");
    let path = dir.join("note.md");
    fs::write(&path, "saved by app").unwrap();
    let record = SelfWriteRecord {
        at: Instant::now(),
        path: path.clone(),
        content: b"saved by app".to_vec(),
    };

    assert!(self_write_still_matches_disk(Some(&record), &path));

    fs::write(&path, "external edit").unwrap();
    assert!(!self_write_still_matches_disk(Some(&record), &path));
}

#[test]
pub(crate) fn write_document_bytes_records_encoded_bytes_for_watcher() {
    let dir = temp_test_dir("self-write-bytes");
    let path = dir.join("utf16.md");
    let holder = Mutex::new(None);
    let bytes = encode_document("字节比较", "UTF-16 LE").unwrap().bytes;

    write_document_bytes(&holder, &path, bytes.clone()).unwrap();

    assert_eq!(fs::read(&path).unwrap(), bytes);
    let record = holder.lock().unwrap();
    assert!(self_write_still_matches_disk(record.as_ref(), &path));
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn save_document_text_reports_unknown_encoding() {
    let dir = temp_test_dir("save-text");
    let path = dir.join("note.md");
    let holder = Mutex::new(None);

    assert!(save_document_text(&holder, &path, "x", Some("Latin-1")).is_err());
    assert!(!path.exists());
    save_document_text(&holder, &path, "正文", None).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), "正文");
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn external_change_protection_uses_dirty_state_from_either_side() {
    assert!(!should_protect_external_change(false, false));
    assert!(should_protect_external_change(true, false));
    assert!(should_protect_external_change(false, true));
    assert!(should_protect_external_change(true, true));
}

#[test]
pub(crate) fn file_watch_scope_is_parent_directory() {
    let target = PathBuf::from("/tmp/note.md");

    assert_eq!(watch_scope_for_file(&target), Path::new("/tmp"));
}

#[test]
pub(crate) fn finder_action_parses_encoded_folder_and_kind() {
    assert_eq!(
        parse_finder_action("mdpreviewer://finder?action=create&path=%2Ftmp%2FMy%20Notes&kind=md"),
        Some(FinderAction::Create {
            folder: PathBuf::from("/tmp/My Notes"),
            kind: "md".to_string(),
        })
    );
    assert!(parse_finder_action("https://example.com/").is_none());
}

#[test]
pub(crate) fn finder_create_uses_non_conflicting_markdown_name() {
    let dir = temp_test_dir("finder-create");
    fs::write(dir.join("新建.md"), "existing").unwrap();

    let created = create_finder_file(&dir, "md").unwrap();

    assert_eq!(created.file_name().unwrap(), "新建 2.md");
    assert_eq!(fs::read_to_string(created).unwrap(), "");
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn read_document_to_string_handles_utf8_bom_and_utf16() {
    let dir = temp_test_dir("encoding-detection");

    // 1. 标准 UTF-8
    let p_utf8 = dir.join("utf8.txt");
    fs::write(&p_utf8, "hello 编码".as_bytes()).unwrap();
    assert_eq!(read_document_to_string(&p_utf8).unwrap(), "hello 编码");

    // 2. 带 BOM 的 UTF-8
    let p_utf8_bom = dir.join("utf8_bom.txt");
    let mut bytes_bom = vec![0xEF, 0xBB, 0xBF];
    bytes_bom.extend_from_slice("with bom 文本".as_bytes());
    fs::write(&p_utf8_bom, &bytes_bom).unwrap();
    assert_eq!(
        read_document_to_string(&p_utf8_bom).unwrap(),
        "with bom 文本"
    );

    // 3. 带 BOM 的 UTF-16 LE
    let p_utf16_le = dir.join("utf16_le.txt");
    let u16s: Vec<u16> = "utf16 文本".encode_utf16().collect();
    let mut bytes_le = vec![0xFF, 0xFE];
    for u in u16s {
        bytes_le.extend_from_slice(&u.to_le_bytes());
    }
    fs::write(&p_utf16_le, &bytes_le).unwrap();
    assert_eq!(read_document_to_string(&p_utf16_le).unwrap(), "utf16 文本");

    // 4. 带 BOM 的 UTF-16 BE
    let p_utf16_be = dir.join("utf16_be.txt");
    let u16s: Vec<u16> = "utf16 be 文本".encode_utf16().collect();
    let mut bytes_be = vec![0xFE, 0xFF];
    for u in u16s {
        bytes_be.extend_from_slice(&u.to_be_bytes());
    }
    fs::write(&p_utf16_be, &bytes_be).unwrap();
    assert_eq!(
        read_document_to_string(&p_utf16_be).unwrap(),
        "utf16 be 文本"
    );

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn build_page_includes_all_ux_enhancement_components() {
    let strings = Strings::for_lang(Lang::En);
    let page = build_page(
        "# Heading",
        "# Heading",
        None,
        EnhanceFlags::default(),
        &strings,
        false,
    );
    assert!(page.contains("code-copy-btn"));
    assert!(page.contains("data-sidebar-section=\"outline\""));
    assert!(page.contains("id=\"btn-split\""));
    assert!(page.contains("id=\"tab-context-menu\""));
    assert!(page.contains("data-tab-action=\"toggle-pin\""));
    assert!(page.contains("data-tab-action=\"close-others\""));
    assert!(page.contains("data-tab-action=\"close-left\""));
    assert!(page.contains("data-tab-action=\"close-right\""));
    assert!(page.contains("data-tab-action=\"close-all\""));
    assert!(page.contains("data-tab-action=\"copy-path\""));
    assert!(page.contains("data-tab-action=\"reveal\""));
    assert!(page.contains("id=\"folder-context-menu\""));
    assert!(page.contains("id=\"input-modal\""));
    assert!(page.contains("class=\"sidebar-stripe\""));
    assert!(page.contains("id=\"btn-sidebar-locate\""));
    assert!(page.contains("id=\"btn-sidebar-collapse\""));
    assert!(page.contains("id=\"btn-sidebar-refresh\""));
    assert!(page.contains("id=\"btn-sidebar-up\""));
    assert!(page.contains("id=\"btn-sidebar-open-folder\""));
    assert!(page.contains("id=\"recent-context-menu\""));
    assert!(page.contains("data-recent-action=\"reveal\""));
    assert!(page.contains("data-recent-action=\"copy-path\""));
    assert!(page.contains("data-recent-action=\"remove\""));
    assert!(page.contains("id=\"sidebar-clear-recent\""));
    assert!(page.contains("id=\"sidebar-tooltip\""));
    assert!(page.contains("'forget-recent:' + path"));
    assert!(page.contains("'reveal-path:' + path"));
    assert!(page.contains("postMessage('clear-recent')"));
    assert!(page.contains("id=\"lightbox\""));
    assert!(page.contains("data-setting=\"word-wrap\""));
    assert!(page.contains("id=\"encoding-control\""));
    assert!(page.contains("id=\"btn-encoding\""));
    assert!(page.contains("id=\"encoding-popover\""));
    assert!(page.contains("order: 1;"));
    assert!(page.contains("order: 2;"));
    assert!(page.contains("border-right: 2px solid"));
}

#[test]
pub(crate) fn build_page_includes_encoding_convert_and_save_as() {
    let strings = Strings::for_lang(Lang::Zh);
    let page = build_page_with_encoding(
        "<p>x</p>",
        "x",
        None,
        EnhanceFlags::default(),
        &strings,
        false,
        "UTF-8 BOM",
    );
    assert!(page.contains("data-encoding=\"UTF-8 BOM\">UTF-8 BOM</button>"));
    assert!(page.contains("class=\"encoding-option active\" data-encoding=\"UTF-8 BOM\""));
    assert!(page.contains("class=\"encoding-option\" data-encoding=\"UTF-8\">"));
    for encoding in ["UTF-8", "UTF-8 BOM", "GBK", "UTF-16 LE", "UTF-16 BE"] {
        assert!(page.contains(&format!("data-convert-encoding=\"{encoding}\"")));
    }
    assert!(page.contains("id=\"btn-save-as\""));
    assert!(page.contains(">以此编码重新打开<"));
    assert!(page.contains(">转换为<"));
    assert!(page.contains("'convert-encoding:' + enc + '\\n' + dom.ta.value"));
    assert!(page.contains("'save-as\\n' + dom.ta.value"));
    assert!(page.contains("matchesShortcut(e, 'save-as')"));
    assert!(page.contains(r#""save-as":"Ctrl+Shift+S""#));
}

#[test]
pub(crate) fn save_as_target_path_fills_missing_extension_from_current_file() {
    let current = Path::new("D:/docs/readme.md");
    assert_eq!(
        save_as_target_path(PathBuf::from("D:/docs/copy"), current),
        PathBuf::from("D:/docs/copy.md")
    );
    assert_eq!(
        save_as_target_path(PathBuf::from("D:/docs/copy.txt"), current),
        PathBuf::from("D:/docs/copy.txt")
    );
    assert_eq!(
        save_as_target_path(PathBuf::from("D:/docs/copy.html"), current),
        PathBuf::from("D:/docs/copy.html")
    );
}

#[test]
pub(crate) fn ipc_messages_parse_into_typed_commands() {
    assert_eq!(parse_ipc_message("open"), Some(IpcMessage::OpenFile));
    assert_eq!(
        parse_ipc_message("open-doc:D:\\docs\\a.md"),
        Some(IpcMessage::OpenDoc(PathBuf::from("D:\\docs\\a.md")))
    );
    assert_eq!(
        parse_ipc_message("open-recent:2"),
        Some(IpcMessage::OpenRecent(2))
    );
    assert_eq!(parse_ipc_message("open-recent:x"), None);
    assert_eq!(
        parse_ipc_message("tab-action:close-others:7"),
        Some(IpcMessage::TabAction {
            action: TabAction::CloseOthers,
            id: 7,
            content: None,
        })
    );
    assert_eq!(
        parse_ipc_message("tab-action:toggle-pin:9"),
        Some(IpcMessage::TabAction {
            action: TabAction::TogglePin,
            id: 9,
            content: None,
        })
    );
    assert_eq!(
        parse_ipc_message("tab-action:close-left:4"),
        Some(IpcMessage::TabAction {
            action: TabAction::CloseLeft,
            id: 4,
            content: None,
        })
    );
    assert_eq!(
        parse_ipc_message("tab-action:close-right:5"),
        Some(IpcMessage::TabAction {
            action: TabAction::CloseRight,
            id: 5,
            content: None,
        })
    );
    assert_eq!(
        parse_ipc_message("tab-action:close-all:5"),
        Some(IpcMessage::TabAction {
            action: TabAction::CloseAll,
            id: 5,
            content: None,
        })
    );
    assert_eq!(parse_ipc_message("sidebar-up"), Some(IpcMessage::SidebarUp));
    assert_eq!(
        parse_ipc_message("sidebar-open-folder"),
        Some(IpcMessage::SidebarOpenFolder)
    );
    assert_eq!(
        parse_ipc_message("sidebar-locate-active"),
        Some(IpcMessage::SidebarLocateActive)
    );
    assert_eq!(
        parse_ipc_message("sidebar-collapse-all"),
        Some(IpcMessage::SidebarCollapseAll)
    );
    assert_eq!(
        parse_ipc_message("sidebar-refresh"),
        Some(IpcMessage::SidebarRefresh)
    );
    assert_eq!(
        parse_ipc_message("sidebar-toggle-dir:D:\\book\\sub"),
        Some(IpcMessage::SidebarToggleDir(PathBuf::from("D:\\book\\sub")))
    );
    assert_eq!(
        parse_ipc_message("sidebar-create-file:D:\\book\n第 3 章"),
        Some(IpcMessage::SidebarCreateFile {
            dir: PathBuf::from("D:\\book"),
            name: "第 3 章".to_string(),
        })
    );
    assert_eq!(
        parse_ipc_message("sidebar-create-dir:D:\\book\n大纲"),
        Some(IpcMessage::SidebarCreateDir {
            dir: PathBuf::from("D:\\book"),
            name: "大纲".to_string(),
        })
    );
    assert_eq!(
        parse_ipc_message("sidebar-rename:D:\\book\\a.md\nb.md"),
        Some(IpcMessage::SidebarRename {
            path: PathBuf::from("D:\\book\\a.md"),
            new_name: "b.md".to_string(),
        })
    );
    assert_eq!(
        parse_ipc_message("sidebar-delete:D:\\book\\a.md"),
        Some(IpcMessage::SidebarDelete(PathBuf::from("D:\\book\\a.md")))
    );
    assert_eq!(
        parse_ipc_message("tab-action:activate:3\nline one\nline: two"),
        Some(IpcMessage::TabAction {
            action: TabAction::Activate,
            id: 3,
            content: Some("line one\nline: two".to_string()),
        })
    );
    assert_eq!(parse_ipc_message("tab-action:activate:abc"), None);
    assert_eq!(parse_ipc_message("tab-action:rename:3"), None);
    assert_eq!(
        parse_ipc_message("reading-progress:7:0.25"),
        Some(IpcMessage::ReadingProgress {
            tab_id: 7,
            progress: 0.25,
        })
    );
    assert_eq!(
        parse_ipc_message("reading-progress:0.25"),
        None,
        "没有标签 id 的旧格式要拒掉"
    );
    assert_eq!(parse_ipc_message("reading-progress:abc:0.25"), None);
    assert_eq!(
        parse_ipc_message("reading-zoom:7:130"),
        Some(IpcMessage::ReadingZoom {
            tab_id: 7,
            zoom: 130.0,
        })
    );
    assert_eq!(parse_ipc_message("reading-zoom:130"), None);
    assert_eq!(parse_ipc_message("reading-zoom:abc:130"), None);
    assert_eq!(
        parse_ipc_message("remember-position:1\n0.5\n130"),
        Some(IpcMessage::RememberPosition {
            remember: true,
            progress: 0.5,
            zoom: Some(130.0),
        })
    );
    assert_eq!(
        parse_ipc_message("render-markdown-anyway"),
        Some(IpcMessage::RenderMarkdownAnyway)
    );
    assert_eq!(
        parse_ipc_message("remember-position:0\n0.5\n70"),
        Some(IpcMessage::RememberPosition {
            remember: false,
            progress: 0.5,
            zoom: Some(70.0),
        })
    );
    assert_eq!(
        parse_ipc_message("remember-position:1\n0.5"),
        Some(IpcMessage::RememberPosition {
            remember: true,
            progress: 0.5,
            zoom: None,
        }),
        "旧格式只有位置时不算缩放"
    );
    assert_eq!(
        parse_ipc_message("convert-encoding:GBK\n正文"),
        Some(IpcMessage::ConvertEncoding {
            encoding: "GBK".to_string(),
            content: "正文".to_string(),
        })
    );
    assert_eq!(
        parse_ipc_message("save-as\nbody"),
        Some(IpcMessage::SaveAs("body".to_string()))
    );
    assert_eq!(
        parse_ipc_message("save:a:b"),
        Some(IpcMessage::Save("a:b".to_string()))
    );
    assert_eq!(
        parse_ipc_message("save-skipped"),
        Some(IpcMessage::SaveSkipped)
    );
    assert_eq!(
        parse_ipc_message("set-setting:tab-mode=single"),
        Some(IpcMessage::SetSetting {
            key: "tab-mode".to_string(),
            value: "single".to_string(),
        })
    );
    assert_eq!(parse_ipc_message("set-setting:broken"), None);
    assert_eq!(
        parse_ipc_message("dirty:1"),
        Some(IpcMessage::DirtyChanged(true))
    );
    assert_eq!(
        parse_ipc_message("edit-mode:1"),
        Some(IpcMessage::EditMode(true))
    );
    assert_eq!(
        parse_ipc_message("edit-mode:0"),
        Some(IpcMessage::EditMode(false))
    );
    assert_eq!(parse_ipc_message("edit-mode:2"), None);
    assert_eq!(
        parse_ipc_message("external-change:clean"),
        Some(IpcMessage::ExternalChangeResolved { dirty: false })
    );
    assert_eq!(
        parse_ipc_message("clear-recent"),
        Some(IpcMessage::ClearRecent)
    );
    assert_eq!(parse_ipc_message("refresh"), Some(IpcMessage::Refresh));
    assert_eq!(parse_ipc_message("open-log"), Some(IpcMessage::OpenLog));
    assert_eq!(parse_ipc_message("clear-log"), Some(IpcMessage::ClearLog));
    assert_eq!(
        parse_ipc_message("log-error:something broke"),
        Some(IpcMessage::LogError("something broke".to_string()))
    );
    assert_eq!(
        parse_ipc_message("set-setting:disable-all-shortcuts=on"),
        Some(IpcMessage::SetSetting {
            key: "disable-all-shortcuts".to_string(),
            value: "on".to_string(),
        })
    );
    assert_eq!(
        parse_ipc_message("set-setting:disable-shortcut=close-tab"),
        Some(IpcMessage::SetSetting {
            key: "disable-shortcut".to_string(),
            value: "close-tab".to_string(),
        })
    );
    assert_eq!(parse_ipc_message("open:"), None);
    assert_eq!(parse_ipc_message("bogus"), None);
}

#[test]
pub(crate) fn encode_document_prefixes_bom_for_unicode_encodings() {
    let utf8 = encode_document("中a", "UTF-8").unwrap();
    assert_eq!(utf8.bytes, "中a".as_bytes());
    assert_eq!(utf8.lossy_chars, 0);

    let utf8_bom = encode_document("中a", "UTF-8 BOM").unwrap();
    assert_eq!(&utf8_bom.bytes[..3], &[0xEF, 0xBB, 0xBF]);
    assert_eq!(&utf8_bom.bytes[3..], "中a".as_bytes());

    let le = encode_document("中a", "UTF-16 LE").unwrap();
    assert_eq!(le.bytes, vec![0xFF, 0xFE, 0x2D, 0x4E, 0x61, 0x00]);

    let be = encode_document("中a", "UTF-16 BE").unwrap();
    assert_eq!(be.bytes, vec![0xFE, 0xFF, 0x4E, 0x2D, 0x00, 0x61]);

    assert!(encode_document("x", "Latin-1").is_err());
}

#[cfg(target_os = "windows")]
#[test]
pub(crate) fn encode_document_counts_characters_gbk_cannot_represent() {
    let clean = encode_document("测试 GBK 编码", "GBK").unwrap();
    assert_eq!(clean.lossy_chars, 0);
    assert_eq!(
        decode_windows_codepage(&clean.bytes, 936, true).unwrap(),
        "测试 GBK 编码"
    );

    let lossy = encode_document("前😀中🚀后", "GBK").unwrap();
    assert_eq!(lossy.lossy_chars, 2);
    let decoded = decode_windows_codepage(&lossy.bytes, 936, true).unwrap();
    assert_eq!(decoded.replace('?', ""), "前中后");
    assert!(decoded.contains('?'));
}

#[test]
pub(crate) fn utf8_bom_is_detected_and_preserved_on_write() {
    let dir = temp_test_dir("utf8-bom");
    let path = dir.join("bom.md");
    let mut bytes = vec![0xEF, 0xBB, 0xBF];
    bytes.extend_from_slice("带 BOM".as_bytes());
    fs::write(&path, &bytes).unwrap();

    let (content, encoding) = read_document_with_encoding(&path, None).unwrap();
    assert_eq!(content, "带 BOM");
    assert_eq!(encoding, "UTF-8 BOM");

    let (content, encoding) = read_document_with_encoding(&path, Some("UTF-8 BOM")).unwrap();
    assert_eq!((content.as_str(), encoding), ("带 BOM", "UTF-8 BOM"));

    let (_, encoding) = read_document_with_encoding(&path, Some("UTF-8")).unwrap();
    assert_eq!(encoding, "UTF-8");

    fs::write(&path, encode_document("改写", "UTF-8 BOM").unwrap().bytes).unwrap();
    assert!(fs::read(&path).unwrap().starts_with(&[0xEF, 0xBB, 0xBF]));
    assert_eq!(
        read_document_with_encoding(&path, None).unwrap(),
        ("改写".to_string(), "UTF-8 BOM")
    );

    fs::write(&path, b"").unwrap();
    assert_eq!(
        read_document_with_encoding(&path, Some("UTF-8 BOM"))
            .unwrap()
            .1,
        "UTF-8 BOM"
    );

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn read_and_write_document_with_encoding_roundtrips() {
    let dir = temp_test_dir("encoding-roundtrip");
    let p = dir.join("test.txt");

    // UTF-8
    fs::write(
        &p,
        encode_document("测试 UTF-8 编码", "UTF-8").unwrap().bytes,
    )
    .unwrap();
    let (content, enc) = read_document_with_encoding(&p, None).unwrap();
    assert_eq!(content, "测试 UTF-8 编码");
    assert_eq!(enc, "UTF-8");

    // UTF-16 LE
    fs::write(
        &p,
        encode_document("测试 UTF-16 LE", "UTF-16 LE")
            .unwrap()
            .bytes,
    )
    .unwrap();
    let (content, enc) = read_document_with_encoding(&p, None).unwrap();
    assert_eq!(content, "测试 UTF-16 LE");
    assert_eq!(enc, "UTF-16 LE");

    // UTF-16 BE
    fs::write(
        &p,
        encode_document("测试 UTF-16 BE", "UTF-16 BE")
            .unwrap()
            .bytes,
    )
    .unwrap();
    let (content, enc) = read_document_with_encoding(&p, None).unwrap();
    assert_eq!(content, "测试 UTF-16 BE");
    assert_eq!(enc, "UTF-16 BE");

    #[cfg(target_os = "windows")]
    {
        // GBK
        fs::write(&p, encode_document("测试 GBK 编码", "GBK").unwrap().bytes).unwrap();
        let (content, enc) = read_document_with_encoding(&p, Some("GBK")).unwrap();
        assert_eq!(content, "测试 GBK 编码");
        assert_eq!(enc, "GBK");
    }

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn build_page_includes_auto_update_components() {
    let strings = Strings::for_lang(Lang::En);
    let page = build_page(
        "# Heading",
        "# Heading",
        None,
        EnhanceFlags::default(),
        &strings,
        false,
    );
    assert!(page.contains("id=\"btn-update-available\""));
    assert!(page.contains("id=\"btn-check-update\""));
    assert!(page.contains("id=\"update-modal\""));
    assert!(page.contains("UPDATE_CHECK_INTERVAL_MS"));
    assert!(page.contains("self-update:"));
    assert!(page.contains("isNewerVersion"));
    assert!(page.contains("id=\"update-progress-fill\""));
    assert!(page.contains("window.__setUpdateProgress = setUpdateProgress"));
    assert!(page.contains("window.__setUpdateFailed = setUpdateFailed"));
}

#[test]
pub(crate) fn update_url_whitelist_safety_checks() {
    assert!(updater::is_allowed_update_url(
        "https://github.com/ArnoldRedman/MD-Previewer/releases/download/v1.2.2/MD-Previewer-Setup.exe"
    ));
    assert!(updater::is_allowed_update_url(
        "https://github.com/ArnoldRedman/MD-Previewer/releases/download/v1.2.2/MD-Previewer-windows-x64.exe"
    ));
    assert!(updater::is_allowed_update_url(
        "https://github.com/ArnoldRedman/md-preview/releases/tag/v1.2.2"
    ));
    assert!(!updater::is_allowed_update_url(
        "https://github.com/malicious/repo/releases/download/v1/bad.exe"
    ));
    assert!(!updater::is_allowed_update_url(
        "http://example.com/bad.exe"
    ));
    assert!(!updater::is_allowed_update_url(
        "https://evil-phishing.com/setup.exe"
    ));
}

#[test]
pub(crate) fn page_template_fills_every_placeholder() {
    let strings = Strings::for_lang(Lang::Zh);
    let page = build_page(
        &empty_preview_html(&strings, &[PathBuf::from("/tmp/a.md")]),
        "# 标题",
        Some("file:///tmp/"),
        EnhanceFlags::default(),
        &strings,
        false,
    );
    // 模板里残留 {{...}} 说明占位符名和参数列表对不上
    assert!(!page.contains("{{"), "页面模板存在未替换的占位符");
    // 前端文案通过 __mdPreviewerConfig 注入，页面里必须带上它
    assert!(page.contains(r#"window.__mdPreviewerConfig = {"#));
    assert!(page.contains(&format!(r#""statWordsJs":"{}""#, strings.stat_words)));
}

#[test]
pub(crate) fn page_config_covers_every_frontend_key() {
    let strings = Strings::for_lang(Lang::En);
    let page = build_page("", "", None, EnhanceFlags::default(), &strings, true);
    // 前端脚本里读 CFG.xxx 的字段必须都由 Rust 注入，键名写错前端只会静默拿到 undefined
    let page_js = crate::assets::PAGE_JS;
    let mut checked = 0;
    for (index, _) in page_js.match_indices("CFG.") {
        let rest = &page_js[index + "CFG.".len()..];
        let end = rest
            .find(|c: char| !c.is_ascii_alphanumeric() && c != '_')
            .unwrap_or(rest.len());
        let key = &rest[..end];
        if key.is_empty() {
            continue;
        }
        assert!(
            page.contains(&format!(r#""{key}""#)),
            "页面配置缺少前端要读的 {key}"
        );
        checked += 1;
    }
    assert!(
        checked > 20,
        "只检查到 {checked} 个前端配置项，前端脚本大概没被读到"
    );
}

#[test]
pub(crate) fn frontend_js_manifest_matches_desktop_page_script() {
    // Windows CI 检出（autocrlf=true）下脚本是 CRLF，先归一化再比对多行清单
    let desktop_page = include_str!("../scripts/desktop-page.mjs").replace("\r\n", "\n");
    let expected = crate::assets::FRONTEND_JS_FILES
        .iter()
        .map(|name| format!("'{name}'"))
        .collect::<Vec<_>>()
        .join(",\n  ");
    assert!(
        desktop_page.contains(&expected),
        "scripts/desktop-page.mjs 的前端脚本清单与 src/assets.rs 不一致"
    );
    let assets_rs = include_str!("assets.rs");
    let mut cursor = 0;
    for file in crate::assets::FRONTEND_JS_FILES {
        let marker = format!(r#"include_str!("../frontend/js/{file}")"#);
        let pos = assets_rs[cursor..]
            .find(&marker)
            .unwrap_or_else(|| panic!("src/assets.rs 缺少或顺序不一致: {marker}"));
        cursor += pos + marker.len();
    }
}

/// 首屏页不能带任何文档内容：WebView2 的 NavigateToString 上限是 2MiB，
/// 大文档一旦塞回首屏 HTML 就会连 webview 一起建不出来，表现就是双击文件没反应
#[test]
pub(crate) fn startup_page_stays_small_even_for_a_huge_document() {
    let dir = temp_test_dir("startup-page");
    let file = dir.join("大文件.md");
    let raw = format!(
        "# 标记头\n\n{}\n标记尾\n",
        "正文段落，用来把文件撑过 2MiB。\n".repeat(45_000)
    );
    fs::write(&file, &raw).unwrap();

    let strings = Strings::for_lang(Lang::Zh);
    let page = startup_page(&strings, &[]);
    assert!(
        page.len() < 2 * 1024 * 1024,
        "首屏 HTML 有 {} 字节",
        page.len()
    );
    assert!(!page.contains("标记尾"), "首屏页里混进了文档正文");

    // 同一份文档走「正文进首屏」的老路子就会顶穿上限，这就是首屏必须延后加载的根据
    let (html, flags, _, _) = document_to_html(&file, &raw, false);
    let document_page = build_page(&html, &raw, None, flags, &strings, false);
    assert!(
        document_page.len() > 2 * 1024 * 1024,
        "样本文档只有 {} 字节，撑不到限制值，这个用例已经失去意义",
        document_page.len()
    );

    fs::remove_dir_all(dir).unwrap();
}

// 公式探测的老实现（O(n²)）留在这里当语义基准：它决定过用户看到的行为（要不要加载 KaTeX），
// 改写后必须逐个输入对得上
fn reference_has_unescaped_at(s: &str, index: usize, needle: &str) -> bool {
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

fn reference_has_unescaped_pair(s: &str, open: &str, close: &str) -> bool {
    let mut pos = 0;
    while let Some(rel) = s[pos..].find(open) {
        let start = pos + rel;
        if !reference_has_unescaped_at(s, start, open) {
            pos = start + open.len();
            continue;
        }
        let body_start = start + open.len();
        let mut search = body_start;
        while let Some(close_rel) = s[search..].find(close) {
            let close_at = search + close_rel;
            if reference_has_unescaped_at(s, close_at, close) {
                return true;
            }
            search = close_at + close.len();
        }
        pos = body_start;
    }
    false
}

fn reference_has_inline_dollar_math(s: &str) -> bool {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'$' || !reference_has_unescaped_at(s, i, "$") {
            i += 1;
            continue;
        }
        if bytes.get(i + 1).copied() == Some(b'$')
            || bytes
                .get(i + 1)
                .map(|b| b.is_ascii_whitespace())
                .unwrap_or(true)
        {
            i += 1;
            continue;
        }
        let mut j = i + 1;
        while j < bytes.len() {
            if bytes[j] == b'$'
                && reference_has_unescaped_at(s, j, "$")
                && bytes
                    .get(j.wrapping_sub(1))
                    .map(|b| !b.is_ascii_whitespace())
                    .unwrap_or(false)
            {
                return true;
            }
            j += 1;
        }
        i += 1;
    }
    false
}

fn reference_math(md: &str) -> bool {
    reference_has_unescaped_pair(md, "$$", "$$")
        || reference_has_unescaped_pair(md, r"\[", r"\]")
        || reference_has_unescaped_pair(md, r"\(", r"\)")
        || reference_has_inline_dollar_math(md)
}

/// 穷举小字母表上的全部短输入，确认改写后的探测结果和老实现逐字一致
#[test]
pub(crate) fn math_flags_match_the_reference_scan() {
    let alphabet = ["$", "\\", " ", "a", "[", "]", "(", ")", "\n", "\t", "x"];
    for len in 0..=6usize {
        let total = alphabet.len().pow(len as u32);
        for code in 0..total {
            let mut n = code;
            let mut text = String::new();
            for _ in 0..len {
                text.push_str(alphabet[n % alphabet.len()]);
                n /= alphabet.len();
            }
            assert_eq!(
                reference_math(&text),
                enhance_flags_for(&text).math,
                "公式探测结果和基准实现在 {text:?} 上不一致"
            );
        }
    }
}

/// `$` 密集的大文档不能把打开文件卡住：老实现是 O(n²)，这个输入在 debug 下要几十秒
#[test]
pub(crate) fn math_flag_scan_handles_a_dollar_heavy_document() {
    use std::time::{Duration, Instant};

    let heavy = "$x ".repeat(60_000);
    let start = Instant::now();
    let flags = enhance_flags_for(&heavy);
    let elapsed = start.elapsed();
    assert!(!flags.math, "这份文档里没有成对的 $");
    assert!(
        elapsed < Duration::from_secs(2),
        "180KB 的 $ 密集文档扫了 {elapsed:?}，退回二次复杂度了"
    );

    // 快不等于漏判：真公式照样要认出来
    assert!(enhance_flags_for("行内公式 $a$ 结尾").math);
    assert!(enhance_flags_for("块级公式 $$x$$ 结尾").math);
    assert!(enhance_flags_for(r"方括号公式 \[x\] 结尾").math);
    assert!(enhance_flags_for(r"圆括号公式 \(x\) 结尾").math);
    assert!(!enhance_flags_for("价格 $ 空格结尾").math);
    assert!(!enhance_flags_for("转义过的 \\$a$ 不算公式").math);
}

/// 阅读位置：记住的文件能存下比例，取消记住后记录立刻消失
#[test]
pub(crate) fn reading_positions_survive_a_round_trip() {
    let dir = temp_test_dir("reading-roundtrip");
    let store_path = dir.join("reading-positions.json");
    let doc = dir.join("a.md");
    fs::write(&doc, "# a\n").unwrap();
    let other = dir.join("b.md");
    fs::write(&other, "# b\n").unwrap();

    let mut positions = ReadingPositions::load(&store_path);
    assert_eq!(positions.get(&doc), None);
    positions.set(&doc, 0.375);
    positions.set(&other, 0.0);
    positions.save(&store_path);

    let reloaded = ReadingPositions::load(&store_path);
    assert_eq!(reloaded.get(&doc), Some(0.375));
    assert!(reloaded.remember(&other));
    assert!(!reloaded.remember(&dir.join("never-remembered.md")));

    // 取消记住只是删掉这一条，别的文件不受影响
    let mut positions = reloaded;
    positions.remove(&doc);
    positions.save(&store_path);
    let reloaded = ReadingPositions::load(&store_path);
    assert_eq!(reloaded.get(&doc), None);
    assert_eq!(reloaded.get(&other), Some(0.0));
}

/// 书签记住的缩放：只跟在已记住的文件上，取消记住时一起删掉
#[test]
pub(crate) fn bookmark_zoom_follows_the_remembered_files() {
    let dir = temp_test_dir("reading-zoom");
    let store_path = dir.join("reading-positions.json");
    let bookmarked = dir.join("bookmarked.md");
    fs::write(&bookmarked, "# a\n").unwrap();
    let plain = dir.join("plain.md");
    fs::write(&plain, "# b\n").unwrap();

    let mut positions = ReadingPositions::load(&store_path);
    positions.set(&bookmarked, 0.4);
    positions.set_zoom(&bookmarked, 130.0);
    // 没记住位置的文件不留缩放，它们用页面的全局缩放
    positions.set_zoom(&plain, 150.0);
    assert_eq!(positions.zoom(&plain), None);
    // 损坏值一律丢掉，不然打开时会变成一个离谱的字号
    positions.set_zoom(&bookmarked, 0.0);
    positions.set_zoom(&bookmarked, f64::NAN);
    assert_eq!(positions.zoom(&bookmarked), Some(130.0));
    positions.save(&store_path);

    let reloaded = ReadingPositions::load(&store_path);
    assert_eq!(reloaded.zoom(&bookmarked), Some(130.0));
    assert_eq!(reloaded.zoom(&plain), None, "非书签文件不该有缩放记录");

    // 取消记住：位置和缩放一起消失
    let mut positions = reloaded;
    positions.remove(&bookmarked);
    assert_eq!(positions.zoom(&bookmarked), None);
    positions.save(&store_path);
    let reloaded = ReadingPositions::load(&store_path);
    assert_eq!(reloaded.zoom(&bookmarked), None);
}

/// 旧版本写的配置只有位置没有缩放，照样能读，且没有位置的孤立缩放记录会被清掉
#[test]
pub(crate) fn reading_config_without_zooms_still_loads() {
    let dir = temp_test_dir("reading-legacy");
    let store_path = dir.join("reading-positions.json");
    let doc = dir.join("doc.md");
    fs::write(&doc, "# doc\n").unwrap();
    let orphan = dir.join("orphan.md");
    fs::write(&orphan, "# orphan\n").unwrap();

    let body = serde_json::json!({
        "version": 1,
        "positions": { doc.to_string_lossy(): 0.25 },
        "zooms": { orphan.to_string_lossy(): 140.0 },
    });
    fs::write(&store_path, body.to_string()).unwrap();

    let loaded = ReadingPositions::load(&store_path);
    assert_eq!(loaded.get(&doc), Some(0.25));
    assert_eq!(loaded.zoom(&doc), None, "没有记录的文件退回全局缩放");
    assert_eq!(loaded.zoom(&orphan), None, "没有位置记录的缩放要被清掉");
}

/// 启动时清掉失效记录：文件被删或被移动后不该留在配置里
#[test]
pub(crate) fn reading_positions_drop_records_without_a_file() {
    let dir = temp_test_dir("reading-prune");
    let store_path = dir.join("reading-positions.json");
    let kept = dir.join("kept.md");
    fs::write(&kept, "# kept\n").unwrap();
    let removed = dir.join("removed.md");
    fs::write(&removed, "# removed\n").unwrap();

    let mut positions = ReadingPositions::load(&store_path);
    positions.set(&kept, 1.0);
    positions.set(&removed, 1.0);
    positions.save(&store_path);
    fs::remove_file(&removed).unwrap();

    let reloaded = ReadingPositions::load(&store_path);
    assert_eq!(reloaded.get(&kept), Some(1.0));
    assert_eq!(reloaded.get(&removed), None);

    // 越界和空记录的脏数据不能变成一次跳到底部的恢复
    let mut positions = reloaded;
    positions.set(&kept, 1.5);
    assert_eq!(positions.get(&kept), Some(1.0), "越界比例要被忽略");
    positions.remove(&kept);
    positions.save(&store_path);
    assert!(
        !store_path.exists(),
        "没有记录时不该留下空配置文件: {}",
        store_path.display()
    );
}

/// 纯文本分块只改变 DOM 数量，文本内容必须和整篇渲染逐字一致
#[test]
pub(crate) fn plain_text_chunks_preserve_the_whole_text() {
    let raw: String = (1..=450)
        .map(|n| format!("line {n} <tag> & 值\r\n"))
        .collect();
    let html = txt_to_html(&raw);

    assert!(html.starts_with(r#"<div class="mdp-plain-text">"#));
    assert!(html.ends_with("</div>"));
    assert_eq!(
        html.matches(r#"<div class="mdp-text-chunk">"#).count(),
        3,
        "450 行应该切成 3 块: {html}"
    );
    // 每块取回文本（反转义）再拼起来，应当与原文完全相同
    let mut restored = String::new();
    for chunk in html.split(r#"<div class="mdp-text-chunk">"#).skip(1) {
        let body = chunk.split("</div>").next().unwrap_or("");
        restored.push_str(
            &body
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&amp;", "&"),
        );
    }
    assert_eq!(restored, raw);
}

/// 小文件保持单块：常规文档的 DOM 结构不因为这次改动变多
#[test]
pub(crate) fn plain_text_short_documents_stay_one_chunk() {
    let raw = "短文档\n第二行\n";
    let html = txt_to_html(raw);
    assert_eq!(html.matches(r#"<div class="mdp-text-chunk">"#).count(), 1);
    assert!(html.contains("短文档\n第二行\n</div>"));
}

/// 大 Markdown 才分组懒布局，小文档的 HTML 结构必须和以前一模一样
#[test]
pub(crate) fn markdown_chunks_only_kick_in_for_large_documents() {
    let small: String = (1..=50)
        .map(|n| format!("## 标题 {n}\n\n段落 {n}。\n\n"))
        .collect();
    let html = md_to_html(&small);
    assert!(
        !html.contains("mdp-md-chunk"),
        "小文档不该出现分组包装: {html}"
    );

    // 分组阈值按 Markdown 原文长度算，这里按行重复到超过阈值
    let line = "## 标题\n\n段落内容，用来把体积撑过阈值。\n\n";
    let repeat = (256 * 1024 / line.len()) + 2;
    let large = line.repeat(repeat);
    let chunked = md_to_html(&large);
    let chunks = chunked.matches(r#"<div class="mdp-md-chunk">"#).count();
    assert!(chunks >= 2, "大文档应该切成多组，实际 {chunks} 组");
    assert_eq!(
        chunked.matches(r#"<div class="mdp-md-chunk">"#).count(),
        chunked.matches("</div>").count(),
        "每组都要正确闭合，不能把正文切坏"
    );
    // 分组只加包装，块本身不能多也不能少
    assert_eq!(
        chunked.matches("<h2").count(),
        line.matches("## ").count() * repeat,
        "标题数量必须与原文一致"
    );
}

/// 每 100 个顶层块一组：分块边界落在块之间，不能落在块内部
#[test]
pub(crate) fn markdown_chunk_boundaries_fall_between_blocks() {
    let mut md = String::new();
    for n in 1..=250 {
        md.push_str(&format!("## 标题 {n}\n\n内容 {n}\n\n"));
    }
    let html = md_to_html(&md);
    for chunk in html.split(r#"<div class="mdp-md-chunk">"#).skip(1) {
        let body = chunk.split("</div>").next().unwrap_or("");
        // 一个块（标题/段落）不应被跨组拆开：组内不出现半截的标题
        assert!(
            !body.contains("<h2") || body.contains("</h2>"),
            "标题被跨组拆开了: {body}"
        );
        assert_eq!(
            body.matches("<h2").count(),
            body.matches("</h2>").count(),
            "组内标题必须成对"
        );
        assert_eq!(
            body.matches("<p>").count(),
            body.matches("</p>").count(),
            "组内段落必须成对"
        );
    }
}

/// 超大 Markdown 降级为纯文本：超过阈值不解析 Markdown，提示条要求的"仍按 Markdown 渲染"能覆盖它
#[test]
pub(crate) fn large_markdown_falls_back_to_plain_text() {
    // 阈值按 UTF-8 字节算，这里用 ASCII 撑到刚好超过阈值
    let body = "# 标题\n\n段落\n\n".repeat(LARGE_MARKDOWN_LIMIT / 12 + 8);
    let path = Path::new("huge.md");
    assert!(body.len() > LARGE_MARKDOWN_LIMIT);

    let (html, flags, base_href, degraded) = document_to_html(path, &body, false);
    assert!(degraded, "超过阈值的 Markdown 应该退化成纯文本");
    assert!(html.starts_with(r#"<div class="mdp-plain-text">"#));
    assert!(!html.contains("<h1"), "降级后不应该有 Markdown 解析结果");
    assert!(!flags.math && !flags.mermaid);
    assert_eq!(base_href, None);

    // 用户点了"仍按 Markdown 渲染"就按原文渲染，不再降级
    let (html, _flags, _base, degraded) = document_to_html(path, &body, true);
    assert!(!degraded);
    assert!(html.contains("<h1"), "强制渲染时应该有 Markdown 解析结果");

    // 刚好等于阈值的文件不降级
    let exact = "a".repeat(LARGE_MARKDOWN_LIMIT);
    let (_html, _flags, _base, degraded) = document_to_html(path, &exact, false);
    assert!(!degraded, "等于阈值的文件不算超大");
}

/// 盘没插/网盘没挂时不能把书签当失效记录删掉，只有父目录还在、文件确实没了才算失效
#[test]
pub(crate) fn reading_positions_keep_records_on_missing_volumes() {
    let dir = temp_test_dir("reading-volume");
    let store_path = dir.join("reading-positions.json");
    let deleted = dir.join("deleted.md");
    fs::write(&deleted, "# x\n").unwrap();

    let mut positions = ReadingPositions::load(&store_path);
    positions.set(&deleted, 0.5);
    // 整个目录都不存在：模拟移动硬盘没插（Windows 上就是盘符没了）。
    // 路径必须在各平台都是绝对路径，否则会被当成"非绝对路径的脏数据"丢掉，测不到这条分支
    #[cfg(target_os = "windows")]
    let unmounted = Path::new("Z:/not-mounted/书.md").to_path_buf();
    #[cfg(not(target_os = "windows"))]
    let unmounted = Path::new("/not-mounted/书.md").to_path_buf();
    positions.set(&unmounted, 0.25);
    positions.save(&store_path);
    fs::remove_file(&deleted).unwrap();

    let reloaded = ReadingPositions::load(&store_path);
    assert_eq!(
        reloaded.get(&deleted),
        None,
        "父目录还在、文件没了 → 记录该清理"
    );
    assert_eq!(
        reloaded.get(&unmounted),
        Some(0.25),
        "目录整块不存在（盘没挂）时记录要留着"
    );
}

#[test]
pub(crate) fn closed_tabs_stack_tracks_and_dedups_for_reopen() {
    let dir = temp_test_dir("closed-tabs");
    let a = dir.join("a.md");
    let b = dir.join("b.md");
    let c = dir.join("c.md");
    fs::write(&a, "# A").unwrap();
    fs::write(&b, "# B").unwrap();
    fs::write(&c, "# C").unwrap();

    let mut session = DocumentSession::default();
    let id_a = session.open(a.clone(), false);
    let id_b = session.open(b.clone(), false);
    let normalized_b = session.active().unwrap().path.clone();
    let id_c = session.open(c.clone(), false);
    let normalized_c = session.active().unwrap().path.clone();

    assert!(session.close(id_b));
    assert!(session.close(id_c));
    // 后关的先弹，且已重新打开的会被自动跳过
    assert_eq!(session.pop_closed_tab(), Some(normalized_c));
    session.open(b.clone(), false);
    assert_eq!(session.pop_closed_tab(), None);

    // 关闭其他标签时，被关闭的也进栈
    assert!(session.close_others(id_a));
    assert_eq!(session.pop_closed_tab(), Some(normalized_b));
}

#[test]
pub(crate) fn parses_reopen_tab_and_external_change_discard_ipc() {
    assert_eq!(
        parse_ipc_message("reopen-tab"),
        Some(IpcMessage::ReopenClosedTab)
    );
    assert_eq!(
        parse_ipc_message("external-change:discard"),
        Some(IpcMessage::ExternalChangeDiscard)
    );
    assert_eq!(
        parse_ipc_message("quick-open-list"),
        Some(IpcMessage::QuickOpenList)
    );
}

#[test]
pub(crate) fn csv_and_tsv_render_tables_with_raw_toggle_and_fallbacks() {
    assert!(is_csv_document(Path::new("report.CSV")));
    assert!(is_csv_document(Path::new("rows.tsv")));
    assert!(is_tsv_document(Path::new("rows.TSV")));
    assert!(!is_tsv_document(Path::new("report.csv")));

    let csv = "\u{FEFF}name,note\r\n\"Alice\",\"a, \"\"quoted\"\"\nline2 <script>\"\r\nBob\r\n";
    let (html, flags, _, degraded) = document_to_html(Path::new("sample.csv"), csv, false);
    assert!(!flags.math && !flags.mermaid && !degraded);
    assert!(html.contains(r#"<div class="mdp-csv-viewer" data-view="table">"#));
    assert!(html.contains("CSV · 2 rows × 2 cols"));
    assert!(html.contains("<th>name</th><th>note</th>"));
    assert!(html.contains("<td>Alice</td>"));
    assert!(html.contains("a, \"quoted\"\nline2 &lt;script&gt;"));
    assert!(html.contains("<tr><td>Bob</td><td></td></tr>"));
    assert!(html.contains(r#"<div class="mdp-csv-raw"><div class="mdp-plain-text">"#));

    let tsv = "col1\tcol2\nval1\tval2";
    let tsv_html = csv_to_html(tsv, true);
    assert!(tsv_html.contains("TSV · 1 row × 2 cols"));
    assert!(tsv_html.contains("<th>col1</th><th>col2</th>"));
    assert!(tsv_html.contains("<td>val1</td><td>val2</td>"));

    let empty_html = csv_to_html("   \n", false);
    assert!(!empty_html.contains("mdp-csv-viewer"));
    assert!(empty_html.contains("mdp-plain-text"));

    let mut over_rows = String::from("a,b\n");
    for i in 0..5_005 {
        over_rows.push_str(&format!("{i},v\n"));
    }
    let huge_html = csv_to_html(&over_rows, false);
    assert!(!huge_html.contains("mdp-csv-viewer"));
    assert!(huge_html.contains("mdp-plain-text"));
}

#[test]
pub(crate) fn parses_cli_flags_stdin_and_wait_exit_condition() {
    let args = vec![
        "--edit".to_string(),
        "--wait".to_string(),
        "-".to_string(),
        "--".to_string(),
        "-literal.md".to_string(),
        "--edit".to_string(),
    ];
    let parsed = parse_cli_args(&args);
    assert!(parsed.edit);
    assert!(parsed.wait);
    assert!(parsed.stdin);
    assert!(!parsed.show_help);
    assert_eq!(
        parsed.raw_paths,
        vec![PathBuf::from("-literal.md"), PathBuf::from("--edit")]
    );

    let help = parse_cli_args(&["--help".to_string()]);
    assert!(help.show_help);
    assert!(!help.stdin && !help.wait);

    assert!(!crate::app::should_exit_after_wait_tabs(false, 0));
    assert!(!crate::app::should_exit_after_wait_tabs(true, 1));
    assert!(crate::app::should_exit_after_wait_tabs(true, 0));
}

#[test]
pub(crate) fn quick_open_prioritizes_tabs_workspace_and_recent_with_dedupe() {
    let dir = temp_test_dir("quick-open");
    let sub = dir.join("nested");
    let deep = sub.join("deeper");
    let ignored_git = dir.join(".git");
    let ignored_target = dir.join("target");
    fs::create_dir_all(&deep).unwrap();
    fs::create_dir_all(&ignored_git).unwrap();
    fs::create_dir_all(&ignored_target).unwrap();

    let open_doc = dir.join("active.md");
    let folder_doc = sub.join("notes.md");
    let deep_doc = deep.join("deep.md");
    let ignored_doc = ignored_target.join("artifact.md");
    let recent_doc = dir.join("recent-only.md");
    let deleted_recent = dir.join("gone.md");
    let binary_file = dir.join("image.png");
    let separate_dir = temp_test_dir("quick-open-recent");
    let outside_recent = separate_dir.join("outside.txt");

    fs::write(&open_doc, "# active").unwrap();
    fs::write(&folder_doc, "# notes").unwrap();
    fs::write(&deep_doc, "# deep").unwrap();
    fs::write(&ignored_doc, "# ignored").unwrap();
    fs::write(&recent_doc, "# recent").unwrap();
    fs::write(&binary_file, b"\x89PNG\r\n").unwrap();
    fs::write(&outside_recent, "outside").unwrap();

    let mut session = DocumentSession::default();
    session.open(open_doc.clone(), false);
    let recent = vec![open_doc.clone(), outside_recent.clone(), deleted_recent];
    let raw = quick_open_json(&session, &recent, Some(&dir));
    let items: Vec<serde_json::Value> = serde_json::from_str(&raw).unwrap();

    assert_eq!(items[0]["kind"], "tab");
    assert_eq!(items[0]["name"], "active.md");

    let names = items
        .iter()
        .map(|item| item["name"].as_str().unwrap().to_string())
        .collect::<Vec<_>>();
    assert_eq!(
        names.iter().filter(|n| *n == "active.md").count(),
        1,
        "已打开标签不能和当前目录/最近打开重复"
    );
    assert!(names.contains(&"notes.md".to_string()));
    assert!(names.contains(&"deep.md".to_string()));
    assert!(names.contains(&"recent-only.md".to_string()));
    assert!(names.contains(&"outside.txt".to_string()));
    assert!(!names.contains(&"artifact.md".to_string()));
    assert!(!names.contains(&"gone.md".to_string()));
    assert!(!names.contains(&"image.png".to_string()));

    let outside_item = items
        .iter()
        .find(|item| item["name"] == "outside.txt")
        .unwrap();
    assert_eq!(outside_item["kind"], "recent");
}

#[test]
pub(crate) fn doc_bookmarks_survive_roundtrip_prune_and_cleanup() {
    let dir = temp_test_dir("doc-bookmarks");
    let store_path = dir.join("reading-positions.json");
    let doc = dir.join("notes.md");
    let deleted = dir.join("deleted.md");
    fs::write(&doc, "# Intro\n\nFirst paragraph.\n").unwrap();
    fs::write(&deleted, "# Gone\n").unwrap();

    // 不依赖 positions，单独存书签也能正常落盘与清理
    let mut positions = ReadingPositions::load(&store_path);
    assert!(positions.toggle_bookmark(&doc, 2, "First   paragraph.\n"));
    assert!(positions.toggle_bookmark(&deleted, 0, "Gone"));
    assert_eq!(positions.bookmarks(&doc).len(), 1);
    assert_eq!(positions.bookmarks(&doc)[0].excerpt, "First paragraph.");
    positions.save(&store_path);
    assert!(store_path.exists());

    fs::remove_file(&deleted).unwrap();
    let mut reloaded = ReadingPositions::load(&store_path);
    assert_eq!(reloaded.bookmarks(&doc).len(), 1);
    assert!(
        reloaded.bookmarks(&deleted).is_empty(),
        "已删除文件的书签应被清理"
    );

    // 同一位置或同摘录再次 toggle 应移除
    assert!(!reloaded.toggle_bookmark(&doc, 2, "First paragraph."));
    assert!(reloaded.bookmarks(&doc).is_empty());
    reloaded.save(&store_path);
    assert!(!store_path.exists(), "书签与阅读位置皆空时配置文件应删除");

    // 旧格式无 bookmarks 字段照常加载
    fs::write(
        &store_path,
        format!(r#"{{"version":1,"positions":{{{:?}:0.5}}}}"#, doc),
    )
    .unwrap();
    let compat = ReadingPositions::load(&store_path);
    assert_eq!(compat.get(&doc), Some(0.5));
    assert!(compat.bookmarks(&doc).is_empty());

    assert_eq!(
        parse_ipc_message("toggle-bookmark:4\nParagraph excerpt"),
        Some(IpcMessage::ToggleBookmark {
            block_index: 4,
            excerpt: "Paragraph excerpt".to_string(),
        })
    );
    assert_eq!(
        parse_ipc_message("remove-bookmark:bm-4-0"),
        Some(IpcMessage::RemoveBookmark("bm-4-0".to_string()))
    );
    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn base64_decode_and_export_ipc_messages_work() {
    use crate::markdown::base64_decode;

    assert_eq!(base64_decode("YWJj"), Some(b"abc".to_vec()));
    assert_eq!(
        base64_decode("iVBORw0KGgo=\n"),
        Some(vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a])
    );
    assert_eq!(base64_decode("not-valid!"), None);
    assert_eq!(base64_decode("A==A"), None);

    assert_eq!(
        parse_ipc_message("export-html\n<!DOCTYPE html><html>:test</html>"),
        Some(IpcMessage::ExportHtml(
            "<!DOCTYPE html><html>:test</html>".to_string()
        ))
    );
    assert_eq!(
        parse_ipc_message("export-image\niVBORw0KGgo="),
        Some(IpcMessage::ExportImage("iVBORw0KGgo=".to_string()))
    );
}

#[test]
pub(crate) fn markdown_top_blocks_carry_source_line_markers_with_frontmatter_offset() {
    let md = "---\ntitle: demo\n---\n# Heading\n\nParagraph text\n\n<!-- hidden -->\n\n| A | B |\n|---|---|\n| 1 | 2 |\n";
    let html = md_to_html(md);

    assert!(
        html.contains("<!--mdp-line:3-->\n<h1 id=\"heading\">Heading</h1>"),
        "{html}"
    );
    assert!(
        html.contains("<!--mdp-line:5-->\n<p>Paragraph text</p>"),
        "{html}"
    );
    assert!(html.contains("<!--mdp-line:9-->\n<table>"), "{html}");
    assert!(!html.contains("hidden"), "用户 HTML 注释应继续被消毒剥离");

    // 超过分组阈值的大文档，分组容器内也应保留对应源码行号标记
    let block = "## 章节\n\n正文段落用于填充长度。\n\n";
    let repeat = (256 * 1024 / block.len()) + 2;
    let large = block.repeat(repeat);
    let large_html = md_to_html(&large);
    assert!(
        large_html.contains("<!--mdp-line:0-->\n<h2"),
        "首块应带行号标记"
    );
    assert!(
        large_html.contains("<!--mdp-line:4-->\n<h2"),
        "后续块应递增行号"
    );
}

#[test]
pub(crate) fn plugin_manifest_validation_enforces_tier_permissions_and_css_safety() {
    use crate::plugins::manifest::{parse_and_validate_manifest, sanitize_plugin_css};

    let ok_manifest = r#"{
        "schemaVersion": 1,
        "id": "proto-viewer",
        "name": "Proto Viewer",
        "version": "1.0.0",
        "minAppVersion": "1.9.0",
        "tier": "sandbox",
        "entry": "main.js",
        "contributes": { "extensions": [".PROTO", "proto"] }
    }"#;
    let parsed = parse_and_validate_manifest(ok_manifest).unwrap();
    assert_eq!(parsed.contributes.extensions, vec!["proto".to_string()]);

    // sandbox 不允许声明任何权限
    let bad_sandbox = r#"{
        "schemaVersion": 1,
        "id": "bad-sandbox",
        "name": "Bad",
        "version": "1.0.0",
        "tier": "sandbox",
        "permissions": ["export:file"],
        "entry": "main.js"
    }"#;
    assert!(parse_and_validate_manifest(bad_sandbox).is_err());

    // 声明 commands 但漏声明 ui:command 必须拦截
    let bad_cmd = r#"{
        "schemaVersion": 1,
        "id": "bad-cmd",
        "name": "Bad Cmd",
        "version": "1.0.0",
        "tier": "capability",
        "permissions": ["doc:read"],
        "entry": "main.js",
        "contributes": { "commands": [{ "id": "run", "title": "Run" }] }
    }"#;
    assert!(parse_and_validate_manifest(bad_cmd).is_err());

    // 路径穿越 entry 必须拦截
    let bad_path = r#"{
        "schemaVersion": 1,
        "id": "bad-path",
        "name": "Bad Path",
        "version": "1.0.0",
        "tier": "sandbox",
        "entry": "../escape.js"
    }"#;
    assert!(parse_and_validate_manifest(bad_path).is_err());

    assert!(sanitize_plugin_css(".mdp-plugin-root { color: red; }").is_ok());
    assert!(sanitize_plugin_css("@import url('https://evil.test/a.css');").is_err());
    assert!(sanitize_plugin_css("body { background: url(https://evil.test/p.png); }").is_err());
    assert!(sanitize_plugin_css("body { background: url(file:///etc/passwd); }").is_err());
}

#[test]
pub(crate) fn plugin_zip_extractor_blocks_zip_slip_bad_sha_and_installs_valid_package() {
    use crate::plugins::installer::{extract_plugin_zip, sha256_hex};
    use std::io::Write;

    let dir = temp_test_dir("plugin-zip");
    let plugins_root = dir.join("plugins");

    let build_zip = |files: &[(&str, &str)]| -> Vec<u8> {
        let mut cursor = std::io::Cursor::new(Vec::new());
        {
            let mut zip = zip::ZipWriter::new(&mut cursor);
            let opts = zip::write::SimpleFileOptions::default();
            for (name, body) in files {
                zip.start_file(*name, opts).unwrap();
                zip.write_all(body.as_bytes()).unwrap();
            }
            zip.finish().unwrap();
        }
        cursor.into_inner()
    };

    let manifest = r#"{
        "schemaVersion": 1,
        "id": "demo-fmt",
        "name": "Demo Format",
        "version": "1.0.0",
        "minAppVersion": "1.9.0",
        "tier": "sandbox",
        "entry": "main.js",
        "contributes": { "extensions": ["demo"] }
    }"#;

    // 1. GitHub release 风格的顶层目录包裹 zip 可正常解包并校验 SHA256
    let valid_zip = build_zip(&[
        ("demo-fmt-1.0.0/manifest.json", manifest),
        (
            "demo-fmt-1.0.0/main.js",
            "plugin.registerRenderer(function(){ return { html: '<p>ok</p>' }; });",
        ),
    ]);
    let sha = sha256_hex(&valid_zip);
    let (installed, target, actual_sha) =
        extract_plugin_zip(&valid_zip, Some("demo-fmt"), Some(&sha), &plugins_root).unwrap();
    assert_eq!(installed.id, "demo-fmt");
    assert_eq!(actual_sha, sha);
    assert!(target.join("manifest.json").is_file());

    // 2. SHA256 篡改必须被拦截
    assert!(extract_plugin_zip(
        &valid_zip,
        Some("demo-fmt"),
        Some(&"0".repeat(64)),
        &plugins_root
    )
    .is_err());

    // 3. Zip Slip 路径穿越必须被拦截且不能写到插件目录外
    let slip_zip = build_zip(&[
        ("../../pwned.txt", "evil"),
        ("manifest.json", manifest),
        ("main.js", "x"),
    ]);
    assert!(extract_plugin_zip(&slip_zip, None, None, &plugins_root).is_err());
    assert!(!dir.join("pwned.txt").exists());

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn plugin_manager_lifecycle_permission_escalation_and_sidebar_integration() {
    use crate::plugins::installer::{
        install_from_local_dir, parse_registry_json, RegistrySource, OFFICIAL_REGISTRY_ID,
        OFFICIAL_REGISTRY_URL,
    };
    use crate::plugins::manifest::PluginPermission;
    use crate::plugins::PluginManager;
    use crate::sanitize::sanitize_plugin_html;
    use crate::sidebar::{quick_open_json_with_extra_exts, sidebar_tree_json_with_extra_exts};

    // 校验仓库自带的三个参考插件与 registry.example.json 模板全部合法
    let repo_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let dir = temp_test_dir("plugin-mgr");
    let plugins_root = dir.join("plugins");
    let store_path = dir.join("plugins.json");
    let cache_path = dir.join("plugin-registry-cache.json");

    let mut mgr = PluginManager::load(store_path.clone(), plugins_root.clone(), cache_path);
    for sample in ["proto-viewer", "code-highlight", "theme-nord"] {
        let sample_dir = repo_root.join("plugins-samples").join(sample);
        let (manifest, _, link) =
            install_from_local_dir(&sample_dir, false, &plugins_root).unwrap();
        mgr.register_installed(manifest, "official".to_string(), String::new(), link, true)
            .unwrap();
    }
    assert!(mgr.listed_extensions().contains("proto"));
    assert!(mgr.prefers_preview_for(Path::new("msg_shop.proto")));

    let reg_raw = fs::read_to_string(
        repo_root
            .join("plugins-samples")
            .join("registry.example.json"),
    )
    .unwrap();
    let reg_entries = parse_registry_json(
        &reg_raw,
        &RegistrySource {
            id: OFFICIAL_REGISTRY_ID.to_string(),
            name: "Official".to_string(),
            url: OFFICIAL_REGISTRY_URL.to_string(),
            builtin: true,
            enabled: true,
        },
    )
    .unwrap();
    assert_eq!(reg_entries.len(), 3);

    // 侧栏与快速打开自动纳入插件声明的未知后缀
    let doc_dir = dir.join("workspace");
    fs::create_dir_all(&doc_dir).unwrap();
    let md_doc = doc_dir.join("README.md");
    let custom_doc = doc_dir.join("service.myidl");
    fs::write(&md_doc, "# hi").unwrap();
    fs::write(&custom_doc, "service S {}").unwrap();
    let mut session = DocumentSession::default();
    session.open(md_doc, false);
    let extra = HashSet::from(["myidl".to_string()]);
    let tree: serde_json::Value = serde_json::from_str(&sidebar_tree_json_with_extra_exts(
        &session,
        &[],
        None,
        &HashSet::new(),
        &extra,
    ))
    .unwrap();
    let folder_names: Vec<&str> = tree["folder"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["name"].as_str().unwrap())
        .collect();
    assert!(folder_names.contains(&"service.myidl"));

    let quick: Vec<serde_json::Value> = serde_json::from_str(&quick_open_json_with_extra_exts(
        &session,
        &[],
        None,
        &extra,
    ))
    .unwrap();
    assert!(quick.iter().any(|item| item["name"] == "service.myidl"));

    // 升级后新增未批准权限时自动暂停并记录 pending_permissions
    let cap_dir = plugins_root.join("cap-tool");
    fs::create_dir_all(&cap_dir).unwrap();
    fs::write(
        cap_dir.join("manifest.json"),
        r#"{"schemaVersion":1,"id":"cap-tool","name":"Cap Tool","version":"1.0.0","minAppVersion":"1.9.0","tier":"capability","permissions":["doc:read","ui:command"],"entry":"main.js","contributes":{"commands":[{"id":"run","title":"Run"}]}}"#,
    )
    .unwrap();
    fs::write(
        cap_dir.join("main.js"),
        "plugin.registerCommand('run',function(){});",
    )
    .unwrap();
    mgr.reload_all();
    mgr.toggle_plugin("cap-tool", true, true).unwrap();
    assert!(mgr.has_permission("cap-tool", PluginPermission::DocRead));
    assert!(!mgr.has_permission("cap-tool", PluginPermission::ExportFile));

    // 模拟升级：新增 export:file 权限 → 必须自动暂停
    fs::write(
        cap_dir.join("manifest.json"),
        r#"{"schemaVersion":1,"id":"cap-tool","name":"Cap Tool","version":"1.1.0","minAppVersion":"1.9.0","tier":"capability","permissions":["doc:read","ui:command","export:file"],"entry":"main.js","contributes":{"commands":[{"id":"run","title":"Run"}]}}"#,
    )
    .unwrap();
    mgr.reload_all();
    let escalated = mgr
        .loaded
        .iter()
        .find(|p| p.manifest.id == "cap-tool")
        .unwrap();
    assert!(
        !escalated.record.enabled,
        "新增未批准权限后插件必须自动暂停"
    );
    assert_eq!(
        escalated.record.pending_permissions,
        vec![PluginPermission::ExportFile]
    );
    assert!(mgr.toggle_plugin("cap-tool", true, false).is_err());
    mgr.toggle_plugin("cap-tool", true, true).unwrap();
    assert!(mgr.has_permission("cap-tool", PluginPermission::ExportFile));

    // 市场源保存拒绝 HTTP，并保留官方内置源
    assert!(mgr
        .save_registries(vec![RegistrySource {
            id: "third".to_string(),
            name: "Bad".to_string(),
            url: "http://insecure.example/registry.json".to_string(),
            builtin: false,
            enabled: true,
        }])
        .is_err());

    // 插件 HTML 消毒与 IPC 解析
    let safe = sanitize_plugin_html(
        r#"<details open><summary>Fields</summary><h2 id="m">Msg</h2><script>alert(1)</script><img src=x onerror=alert(2)></details>"#,
    );
    assert!(safe.contains("<details open>"));
    assert!(safe.contains(r#"<h2 id="m">Msg</h2>"#));
    assert!(!safe.contains("<script"));
    assert!(!safe.contains("onerror"));

    assert_eq!(
        parse_ipc_message(
            r#"plugin-toggle:{"id":"proto-viewer","enable":true,"approvePermissions":true}"#
        ),
        Some(IpcMessage::PluginToggle {
            id: "proto-viewer".to_string(),
            enable: true,
            approve_permissions: true,
        })
    );
    assert_eq!(
        parse_ipc_message("plugin-registry-fetch:1"),
        Some(IpcMessage::PluginRegistryFetch { force: true })
    );
    assert_eq!(
        parse_ipc_message("plugin-sanitize:ps-1\n<p>hi</p>"),
        Some(IpcMessage::PluginSanitizeHtml {
            req_id: "ps-1".to_string(),
            html: "<p>hi</p>".to_string(),
        })
    );

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn http_agent_uses_platform_tls_provider_without_panicking_on_https() {
    use std::time::Duration;

    #[cfg(any(target_os = "windows", target_os = "macos"))]
    assert_eq!(
        crate::updater::tls_provider(),
        ureq::tls::TlsProvider::NativeTls
    );
    #[cfg(target_os = "linux")]
    assert_eq!(
        crate::updater::tls_provider(),
        ureq::tls::TlsProvider::Rustls
    );

    // 对不可达回环端口发起 HTTPS 请求：必须返回普通网络 Err，绝不能因 TLS provider 缺失 panic
    let agent =
        crate::updater::build_http_agent(Duration::from_millis(300), Duration::from_millis(300));
    let err = agent.get("https://127.0.0.1:1/registry.json").call();
    assert!(err.is_err(), "回环无效端口应返回可捕获的网络错误而非 panic");
}

#[test]
#[ignore = "hits live GitHub plugin registry"]
pub(crate) fn live_plugin_registry_fetch_and_proto_install_work() {
    use crate::plugins::installer::{
        default_registries, download_and_install_market_plugin, fetch_registries,
    };

    let dir = temp_test_dir("live-plugin-market");
    let cache = dir.join("cache.json");
    let plugins_root = dir.join("plugins");

    let result = fetch_registries(&default_registries(), true, &cache, true);
    assert!(
        result.sources.iter().all(|s| s.ok),
        "市场拉取失败：{:?}",
        result.sources
    );
    let proto = result
        .plugins
        .iter()
        .find(|p| p.id == "proto-viewer")
        .expect("官方市场应包含 proto-viewer");

    let (manifest, target, sha) =
        download_and_install_market_plugin(proto, true, &plugins_root).unwrap();
    assert_eq!(manifest.id, "proto-viewer");
    assert_eq!(sha, proto.sha256);
    assert!(target.join("main.js").is_file());

    let _ = fs::remove_dir_all(dir);
}

#[test]
pub(crate) fn workspace_resolver_finds_proto_imports_symbols_and_blocks_traversal() {
    use crate::paths::local_document_target_from_url;
    use crate::plugins::resolver::{resolve_workspace_file, resolve_workspace_symbol};

    let dir = temp_test_dir("proto-resolver");
    let msg_dir = dir.join("message");
    let obj_dir = dir.join("object");
    fs::create_dir_all(&msg_dir).unwrap();
    fs::create_dir_all(&obj_dir).unwrap();

    let msg_file = msg_dir.join("msg_client_setting.proto");
    let obj_file = obj_dir.join("client_setting.proto");
    let dec_file = obj_dir.join("other.proto");
    fs::write(
        &msg_file,
        "syntax = \"proto3\";\npackage gtproto.message;\nimport \"object/client_setting.proto\";\nmessage CS_CLIENT_SETTING_SAVE { gtproto.object.PcSetting pc_setting = 2; }\n",
    )
    .unwrap();
    fs::write(
        &obj_file,
        "syntax = \"proto3\";\npackage gtproto.object;\nmessage PcSetting { uint32 fps = 1; }\n",
    )
    .unwrap();
    fs::write(
        &dec_file,
        "syntax = \"proto3\";\npackage gtproto.other;\nmessage PcSetting { uint32 fps = 1; }\n",
    )
    .unwrap();

    // 从 message/ 子目录向上命中工作区根下的 object/client_setting.proto
    let resolved_import =
        resolve_workspace_file(&msg_file, None, "object/client_setting.proto").unwrap();
    assert_eq!(resolved_import, normalize_path(obj_file.clone()));

    // 路径穿越与绝对路径一律拒绝
    assert!(resolve_workspace_file(&msg_file, None, "../object/client_setting.proto").is_none());
    assert!(resolve_workspace_file(&msg_file, None, "/etc/passwd").is_none());

    // 跨文件类型符号精确命中 package + message，并返回对应锚点
    let (target, anchor) = resolve_workspace_symbol(
        &msg_file,
        Some(&dir),
        "gtproto.object.PcSetting",
        &["object/client_setting.proto".to_string()],
        Some("proto-PcSetting"),
    )
    .unwrap();
    assert_eq!(target, normalize_path(obj_file.clone()));
    assert_eq!(anchor, "proto-PcSetting");

    // 即使未传 imports，也能按 package 评分在工作区内精确选中 gtproto.object 而非 gtproto.other
    let (fallback_target, _) =
        resolve_workspace_symbol(&msg_file, Some(&dir), "gtproto.object.PcSetting", &[], None)
            .unwrap();
    assert_eq!(fallback_target, normalize_path(obj_file.clone()));

    // file:// 本地链接保留 #fragment 供跨文件锚点跳转
    let url = url::Url::from_file_path(&obj_file).unwrap();
    let (url_path, frag) =
        local_document_target_from_url(&format!("{url}#proto-PcSetting")).unwrap();
    assert_eq!(url_path, normalize_path(obj_file));
    assert_eq!(frag.as_deref(), Some("proto-PcSetting"));

    assert_eq!(
        parse_ipc_message(
            r#"plugin-open-ref:{"kind":"file","target":"object/client_setting.proto"}"#
        ),
        Some(IpcMessage::PluginOpenRef(
            r#"{"kind":"file","target":"object/client_setting.proto"}"#.to_string()
        ))
    );

    let _ = fs::remove_dir_all(dir);
}

#[test]
fn plugin_preview_default_switches_restored_and_newly_supported_tabs() {
    use crate::plugins::manifest::{
        PluginCategory, PluginContributes, PluginDefaultView, PluginManifest, PluginTier,
    };
    use crate::plugins::PluginManager;

    let dir = std::env::temp_dir().join(format!(
        "md-previewer-plugin-preview-default-{}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&dir);
    let plugins_root = dir.join("plugins");
    fs::create_dir_all(&plugins_root).unwrap();
    let mut mgr = PluginManager::load(
        dir.join("plugins.json"),
        plugins_root.clone(),
        dir.join("cache.json"),
    );

    // 模拟重启恢复会话或安装插件前已打开的标签：普通文本和 proto 初始均为编辑态
    let mut session = DocumentSession::default();
    let proto_clean = session.open(dir.join("clean.proto"), false);
    let proto_dirty = session.open(dir.join("dirty.proto"), false);
    let plain_txt = session.open(dir.join("notes.txt"), false);
    session.get_mut(proto_dirty).unwrap().dirty = true;
    assert!(session.get_mut(proto_clean).unwrap().edit_mode);

    // 刚安装插件时只对新增的 proto 后缀切入预览态，且不打断未保存的脏标签
    let before_exts = mgr.preview_extensions();
    assert!(before_exts.is_empty());

    let p_dir = plugins_root.join("proto-viewer");
    fs::create_dir_all(&p_dir).unwrap();
    fs::write(
        p_dir.join("main.js"),
        "plugin.registerRenderer(()=>'<p>ok</p>');",
    )
    .unwrap();
    let manifest = PluginManifest {
        schema_version: 1,
        id: "proto-viewer".to_string(),
        name: "Protobuf".to_string(),
        version: "1.0.1".to_string(),
        min_app_version: "2.0.0".to_string(),
        author: "t".to_string(),
        description: "d".to_string(),
        category: PluginCategory::Format,
        tier: PluginTier::Sandbox,
        entry: Some("main.js".to_string()),
        style: None,
        permissions: vec![],
        contributes: PluginContributes {
            extensions: vec!["proto".to_string()],
            themes: vec![],
            commands: vec![],
            default_view: Some(PluginDefaultView::Preview),
        },
        settings_schema: vec![],
    };
    fs::write(
        p_dir.join("manifest.json"),
        serde_json::to_string(&manifest).unwrap(),
    )
    .unwrap();
    mgr.register_installed(manifest, "official".to_string(), String::new(), None, true)
        .unwrap();
    let after_exts = mgr.preview_extensions();
    assert!(after_exts.contains("proto"));
    let gained: HashSet<String> = after_exts.difference(&before_exts).cloned().collect();
    mgr.apply_preview_default(&mut session, Some(&gained));

    assert!(
        !session.get_mut(proto_clean).unwrap().edit_mode,
        "非脏 proto 标签应立即切入插件预览态"
    );
    assert!(
        session.get_mut(proto_dirty).unwrap().edit_mode,
        "有未保存编辑的 proto 标签应保持编辑态"
    );
    assert!(
        session.get_mut(plain_txt).unwrap().edit_mode,
        "无插件覆盖的普通文本保持编辑态"
    );

    // 校验示例 proto-viewer 脚本不含 UTF-8 替换乱码字符
    let proto_main = fs::read_to_string("plugins-samples/proto-viewer/main.js").unwrap();
    assert!(
        !proto_main.contains('\u{FFFD}'),
        "proto-viewer/main.js 不得包含 U+FFFD 乱码字符"
    );

    let _ = fs::remove_dir_all(dir);
}

#[test]
fn escape_js_escapes_nul_bytes_without_truncating_script() {
    use crate::escape::escape_js;

    // 紧跟数字时必须用 \u0000 而非 \0，避免在严格模式下形成非法八进制转义
    let escaped = escape_js("a\01'b\\c\nd\re\u{2028}f\u{2029}g\0");
    assert!(!escaped.contains('\0'));
    assert_eq!(escaped, "a\\u00001\\'b\\\\c\\nd\\re\\u2028f\\u2029g\\u0000");

    let raw = "# 数学试卷\n\n函数 $f(x)$ 单调递增。\n\0";
    let (html, flags, _, degraded) = document_to_html(Path::new("exam.md"), raw, false);
    assert!(!degraded);
    assert!(flags.math);
    assert!(html.contains("数学试卷"));
    assert!(!escape_js(&html).contains('\0'));
    assert!(!escape_js(raw).contains('\0'));
}
