//! The links and files that a launch of the app hands over.

/// Strip `argv[0]` (our own executable path) from a launch argument vector.
pub fn launch_file_args<I: IntoIterator<Item = String>>(arguments: I) -> Vec<String> {
    let arguments = arguments.into_iter().skip(1);
    // A Linux desktop expands %u to a file URI or a local path.
    #[cfg(target_os = "linux")]
    let arguments = arguments.map(|argument| {
        url::Url::parse(&argument)
            .ok()
            .filter(|url| url.scheme() == "file")
            .and_then(|url| url.to_file_path().ok())
            .and_then(|path| path.into_os_string().into_string().ok())
            .unwrap_or(argument)
    });
    arguments.collect()
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::launch_file_args;

    #[test]
    fn keeps_each_operand_intact_and_decodes_file_uris() {
        let link = "endstate://claim?token=example";
        let path = "/saves/Café notes #1.endstate";
        let uri = "file:///saves/Caf%C3%A9%20notes%20%231.endstate";
        assert_eq!(
            launch_file_args(["endstate-gui", link, path, uri].map(String::from)),
            vec![link.to_owned(), path.to_owned(), path.to_owned()]
        );
    }
}
