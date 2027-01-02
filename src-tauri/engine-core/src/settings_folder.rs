//! Where the settings of a save go that do not come to this computer: a new folder in the person's home folder. The
//! engine makes it, and it refuses a folder that has something in it.

use std::path::{Path, PathBuf};

/// A system takes 255 bytes, or 255 units of UTF-16. The rest is for the words around the name and a number.
const LONGEST_NAME: usize = 120;

/// The name of the save as a part of a folder name, on every system.
fn name_part(save: &str) -> String {
    let mut name = String::new();
    for ch in save.trim().chars() {
        if name.len() + ch.len_utf8() > LONGEST_NAME {
            break;
        }
        let is_plain =
            !ch.is_control() && !matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|');
        name.push(if is_plain { ch } else { '_' });
    }
    // Windows takes no name that ends in one of these.
    name.trim_end_matches(|ch: char| ch == '.' || ch.is_whitespace())
        .to_string()
}

/// The first such folder in `home` that is not there. Nothing is made.
pub fn free(home: &Path, save: &str) -> Result<PathBuf, String> {
    let name = match name_part(save) {
        name if name.is_empty() => "Settings from a save".to_string(),
        name => format!("Settings from {name}"),
    };
    for number in 1..1000 {
        let folder = home.join(match number {
            1 => name.clone(),
            _ => format!("{name} ({number})"),
        });
        // A link that leads nowhere takes the name too.
        match folder.symlink_metadata() {
            Ok(_) => continue,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(folder),
            Err(error) => return Err(format!("{}: {error}", folder.display())),
        }
    }
    Err(format!(
        "{} has too many folders with this name",
        home.display()
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn name_of(home: &Path, save: &str) -> String {
        let folder = free(home, save).unwrap();
        assert_eq!(folder.parent(), Some(home));
        folder.file_name().unwrap().to_string_lossy().into_owned()
    }

    #[test]
    fn a_folder_that_is_there_is_never_named_again() {
        let home = tempfile::tempdir().unwrap();
        assert_eq!(name_of(home.path(), "desk"), "Settings from desk");
        std::fs::create_dir(home.path().join("Settings from desk")).unwrap();
        std::fs::write(home.path().join("Settings from desk (2)"), "a file").unwrap();
        assert_eq!(name_of(home.path(), "desk"), "Settings from desk (3)");
    }

    #[test]
    fn a_name_never_leaves_the_home_folder() {
        let home = tempfile::tempdir().unwrap();
        assert_eq!(
            name_of(home.path(), "../a\\b: c?"),
            "Settings from .._a_b_ c_"
        );
        assert_eq!(name_of(home.path(), " my desk. "), "Settings from my desk");
        assert_eq!(name_of(home.path(), " .. "), "Settings from a save");
        assert_eq!(name_of(home.path(), ""), "Settings from a save");
    }

    #[test]
    fn a_long_name_is_cut_between_letters() {
        let home = tempfile::tempdir().unwrap();
        let name = name_of(home.path(), &"漢".repeat(200));
        assert!(name.len() <= LONGEST_NAME + 20 && name.ends_with('漢'));
    }
}
