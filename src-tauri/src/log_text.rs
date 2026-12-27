//! What the debug files of a development build may hold.

const START: &str = "data:image/";
const DATA: &str = ";base64,";

/// The line without the bytes of icons. One save can hold megabytes of them.
/// `withoutIcons` in `src/lib/png-icon.ts` does the same for the files that the frontend writes.
pub fn without_icons(line: &str) -> String {
    let mut out = String::with_capacity(line.len().min(4096));
    let mut rest = line;
    while let Some(at) = rest.find(START) {
        let (before, from) = rest.split_at(at);
        out.push_str(before);
        let kind = &from[START.len()..];
        let kind_len = kind
            .find(|c: char| !(c.is_ascii_alphanumeric() || "._+-".contains(c)))
            .unwrap_or(kind.len());
        if kind_len == 0 || !kind[kind_len..].starts_with(DATA) {
            out.push_str(START);
            rest = kind;
            continue;
        }
        let data = &kind[kind_len + DATA.len()..];
        let data_len = data
            .find(|c: char| !(c.is_ascii_alphanumeric() || "+/=".contains(c)))
            .unwrap_or(data.len());
        out.push_str("(icon)");
        rest = &data[data_len..];
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::without_icons;

    #[test]
    fn leaves_no_icon_and_everything_else_as_it_is() {
        let line = r#"{"id":"é","icon":"data:image/png;base64,iVBO+/Rw==","name":"data:image/png is a word"},{"icon":"data:image/svg+xml;base64,AAAA"}"#;
        assert_eq!(
            without_icons(line),
            r#"{"id":"é","icon":"(icon)","name":"data:image/png is a word"},{"icon":"(icon)"}"#
        );
    }

    #[test]
    fn copes_with_a_line_that_ends_in_an_icon_or_has_none() {
        assert_eq!(without_icons("x data:image/png;base64,iVBO"), "x (icon)");
        assert_eq!(without_icons("data:image/"), "data:image/");
        assert_eq!(without_icons("no icon"), "no icon");
        assert_eq!(without_icons(""), "");
    }
}
