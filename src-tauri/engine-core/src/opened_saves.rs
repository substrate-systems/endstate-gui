//! Saves with a password: which files are locked, and the folders where opened ones lie.
//!
//! Each opened save has a folder of its own below `opened-saves` in the app's local data. It holds the readable save
//! and the logs of its runs. Another try after a setup that was cut off uses it without the password, and a later save
//! can need it after a setup with settings of Home Manager. So a folder gets a mark before the first run that changes
//! this computer. A folder with the mark goes only when the person says so. One without it goes at the end of the app,
//! and after a crash at the next start.

use serde::Serialize;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

/// The first line of a file that is encrypted with age.
const LOCKED_LINE: &[u8] = b"age-encryption.org/v1\n";
const ROOT: &str = "opened-saves";
const PREFIX: &str = "opened-";
const SETUP_STARTED: &str = "setup-started";

/// The paths that are locked saves. The content decides, not the name. One that cannot be read is not in the answer:
/// the command that opens it says why.
pub fn locked_saves(paths: Vec<String>) -> Vec<String> {
    paths
        .into_iter()
        .filter(|path| is_locked(Path::new(path)).unwrap_or(false))
        .collect()
}

fn is_locked(path: &Path) -> io::Result<bool> {
    // Opening a pipe would wait for its other end.
    if !fs::metadata(path)?.is_file() {
        return Ok(false);
    }
    let mut start = Vec::with_capacity(LOCKED_LINE.len());
    File::open(path)?
        .take(LOCKED_LINE.len() as u64)
        .read_to_end(&mut start)?;
    Ok(start == LOCKED_LINE)
}

/// Puts a finished locked save in the place of the file that the person wants to replace. The engine replaces no file, so
/// it writes the new one beside the old one, and only this step touches the old one. It is one rename in one folder:
/// whatever fails, one of the two whole files is there under the name.
pub fn replace_with_locked(new: &str, old: &str) -> Result<(), String> {
    let (from, to) = (Path::new(new), Path::new(old));
    if from.parent() != to.parent() || from == to {
        return Err("The new file has to lie beside the one that it replaces.".to_string());
    }
    // A file that anybody can read must never come under a name that says "locked".
    let locked = is_locked(from).map_err(|e| format!("Could not read the new file: {e}"))?;
    let result = if locked {
        fs::rename(from, to).map_err(|e| format!("Could not replace the file: {e}"))
    } else {
        Err("The new file is not locked.".to_string())
    };
    if result.is_err() {
        // Nobody asked for a second file. When it stays, it is a locked one.
        let _ = fs::remove_file(from);
    }
    result
}

/// Makes an empty folder for one opened save. On Linux and macOS only this user can enter it.
pub fn make(app_data: &Path) -> Result<PathBuf, String> {
    let root = app_data.join(ROOT);
    let mut folder = tempfile::Builder::new();
    folder.prefix(PREFIX);
    // Without this the folder gets the usual rights, and then every user of the computer can read the save.
    #[cfg(unix)]
    folder.permissions(std::os::unix::fs::PermissionsExt::from_mode(0o700));
    fs::create_dir_all(&root)
        .and_then(|()| folder.tempdir_in(&root))
        .map(tempfile::TempDir::keep)
        .map_err(|e| format!("Failed to make the folder for the opened save: {e}"))
}

/// Marks the folder before a run that changes this computer. Such a run must not start without the mark.
pub fn keep(app_data: &Path, folder: &str) -> Result<(), String> {
    File::create(own_folder(app_data, folder)?.join(SETUP_STARTED))
        .and_then(|mark| mark.sync_all())
        .map_err(|e| format!("Failed to keep the folder of the opened save: {e}"))
}

/// Removes one folder with all that is in it. A folder with the mark goes only with `after_setup`, and the answer says
/// whether it went.
pub fn remove(app_data: &Path, folder: &str, after_setup: bool) -> Result<bool, String> {
    if let Err(e) = fs::symlink_metadata(folder) {
        if e.kind() == io::ErrorKind::NotFound {
            return Ok(true);
        }
    }
    let folder = own_folder(app_data, folder)?;
    let failed = |e: io::Error| format!("Failed to delete the folder of the opened save: {e}");
    let mark = folder.join(SETUP_STARTED);
    if mark.try_exists().map_err(failed)? {
        if !after_setup {
            return Ok(false);
        }
        // First, so that the next start finishes what stops halfway.
        fs::remove_file(&mark).map_err(failed)?;
    }
    fs::remove_dir_all(&folder).map_err(failed)?;
    Ok(true)
}

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Left {
    /// The folders that a setup uses.
    pub kept: Vec<PathBuf>,
    /// The folders that could not be deleted. A readable save can be in them.
    pub failed: Vec<PathBuf>,
}

/// The folders that no setup uses.
pub fn unstarted(app_data: &Path) -> Vec<PathBuf> {
    let entries = fs::read_dir(app_data.join(ROOT)).into_iter().flatten();
    entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|folder| is_own(folder) && !folder.join(SETUP_STARTED).exists())
        .collect()
}

/// Removes the folders that no setup uses, at the start and at the end of the app. One that stays does not stop the rest.
pub fn clean(app_data: &Path) -> Result<Left, String> {
    let root = app_data.join(ROOT);
    let entries = match fs::read_dir(&root) {
        Ok(entries) => entries,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Left::default()),
        Err(e) => {
            return Err(format!(
                "Failed to read the folder of the opened saves: {e}"
            ))
        }
    };
    let mut left = Left::default();
    for entry in entries.flatten() {
        let folder = entry.path();
        if !is_own(&folder) {
            continue;
        }
        match remove(app_data, &folder.to_string_lossy(), false) {
            Ok(true) => {}
            Ok(false) => left.kept.push(folder),
            Err(_) => left.failed.push(folder),
        }
    }
    left.kept.sort();
    left.failed.sort();
    Ok(left)
}

fn is_own(folder: &Path) -> bool {
    folder
        .file_name()
        .is_some_and(|name| name.to_string_lossy().starts_with(PREFIX))
        && fs::symlink_metadata(folder).is_ok_and(|kind| kind.is_dir())
}

/// Whether a file at this place would go with the folder of an opened save. The place need not be there yet.
pub fn is_inside_one(place: &Path) -> bool {
    let there = place.ancestors().find_map(|one| fs::canonicalize(one).ok());
    let folders: Vec<_> = there.iter().flat_map(|one| one.ancestors()).collect();
    folders
        .windows(2)
        .any(|pair| is_own(pair[0]) && pair[1].file_name().is_some_and(|name| name == ROOT))
}

/// Refuses each path that is no folder from `make`, so that nothing else is marked, written to or deleted.
pub fn own_folder(app_data: &Path, folder: &str) -> Result<PathBuf, String> {
    let given = Path::new(folder);
    let real = |path: &Path| fs::canonicalize(path).ok();
    let lies_there = given
        .parent()
        .and_then(real)
        .is_some_and(|parent| Some(parent) == real(&app_data.join(ROOT)));
    if lies_there && is_own(given) {
        return Ok(given.to_path_buf());
    }
    Err("This is no folder of an opened save.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(path: &Path) -> String {
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn the_first_line_says_that_a_save_is_locked() {
        let folder = tempfile::tempdir().unwrap();
        let file = |name: &str, content: &[u8]| {
            let path = folder.path().join(name);
            fs::write(&path, content).unwrap();
            text(&path)
        };
        let locked = file("work.endstate", b"age-encryption.org/v1\n-> scrypt");
        let renamed = file("photo.jpg", b"age-encryption.org/v1\n");
        let others = [
            file("zip (locked).endstate", b"PK\x03\x04"),
            file("empty.endstate", b""),
            file("half.endstate", b"age-encryption.org/v1"),
            file("later.endstate", b"age-encryption.org/v12\n"),
            text(folder.path()),
            text(&folder.path().join("missing.endstate")),
        ];
        let paths = [others.to_vec(), vec![locked.clone(), renamed.clone()]].concat();
        assert_eq!(locked_saves(paths), [locked, renamed]);
    }

    #[test]
    fn a_locked_save_takes_the_place_of_the_old_file() {
        let folder = tempfile::tempdir().unwrap();
        let new = folder.path().join("new.endstate");
        let old = folder.path().join("my.endstate");
        fs::write(&new, b"age-encryption.org/v1\nnew").unwrap();
        fs::write(&old, b"old").unwrap();
        replace_with_locked(&text(&new), &text(&old)).unwrap();
        assert_eq!(fs::read(&old).unwrap(), b"age-encryption.org/v1\nnew");
        assert!(!new.exists());
    }

    #[test]
    fn the_old_file_survives_each_step_that_fails() {
        let folder = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let old = folder.path().join("my.endstate");
        fs::write(&old, b"old").unwrap();
        let survives = |new: &Path| {
            assert!(replace_with_locked(&text(new), &text(&old)).is_err());
            assert_eq!(fs::read(&old).unwrap(), b"old");
        };
        // The engine wrote nothing.
        survives(&folder.path().join("missing.endstate"));
        // What lies there is not locked. It does not stay either.
        let readable = folder.path().join("readable.endstate");
        fs::write(&readable, b"PK").unwrap();
        survives(&readable);
        assert!(!readable.exists());
        // Between two folders a rename can become a copy, which can stop halfway.
        let elsewhere = other.path().join("new.endstate");
        fs::write(&elsewhere, b"age-encryption.org/v1\n").unwrap();
        survives(&elsewhere);
        // The file itself is no new one, and it stays.
        survives(&old);
    }

    #[test]
    fn a_rename_that_the_system_refuses_leaves_the_old_one_and_no_second_file() {
        let folder = tempfile::tempdir().unwrap();
        let new = folder.path().join("new.endstate");
        let old = folder.path().join("my.endstate");
        fs::write(&new, b"age-encryption.org/v1\n").unwrap();
        // No system puts a file in the place of a folder that is not empty.
        fs::create_dir(&old).unwrap();
        fs::write(old.join("inside"), b"old").unwrap();
        assert!(replace_with_locked(&text(&new), &text(&old)).is_err());
        assert_eq!(fs::read(old.join("inside")).unwrap(), b"old");
        assert!(!new.exists());
    }

    #[test]
    fn a_folder_goes_at_the_next_start_unless_a_setup_used_it() {
        let app_data = tempfile::tempdir().unwrap();
        assert_eq!(clean(app_data.path()).unwrap(), Left::default());

        let looked_at = make(app_data.path()).unwrap();
        let set_up = make(app_data.path()).unwrap();
        for folder in [&looked_at, &set_up] {
            fs::write(folder.join("work.endstate"), "readable").unwrap();
            fs::create_dir(folder.join("Runs")).unwrap();
            fs::write(folder.join("Runs").join("engine.log"), "readable").unwrap();
        }
        keep(app_data.path(), &text(&set_up)).unwrap();

        let left = clean(app_data.path()).unwrap();
        assert_eq!(left.kept, [set_up.clone()]);
        assert!(left.failed.is_empty());
        assert!(!looked_at.exists());
        assert!(set_up.join("work.endstate").exists());

        assert_eq!(remove(app_data.path(), &text(&set_up), false), Ok(false));
        assert!(set_up.exists());
        assert_eq!(remove(app_data.path(), &text(&set_up), true), Ok(true));
        assert!(!set_up.exists());
        assert_eq!(remove(app_data.path(), &text(&set_up), true), Ok(true));
    }

    #[test]
    fn nothing_but_such_a_folder_is_marked_or_deleted() {
        let app_data = tempfile::tempdir().unwrap();
        let opened = make(app_data.path()).unwrap();
        let inside = opened.join("opened-inside");
        fs::create_dir(&inside).unwrap();
        let root = app_data.path().join(ROOT);
        let own = root.join("notes");
        fs::create_dir(&own).unwrap();
        let elsewhere = app_data.path().join("opened-elsewhere");
        fs::create_dir(&elsewhere).unwrap();
        for folder in [
            text(&inside),
            text(&root),
            text(&own),
            text(&elsewhere),
            text(&root.join("..").join("opened-elsewhere")),
            text(&opened.join("..")),
            String::new(),
        ] {
            assert!(keep(app_data.path(), &folder).is_err(), "{folder}");
            assert!(
                matches!(remove(app_data.path(), &folder, true), Err(_) | Ok(true)),
                "{folder}"
            );
        }
        clean(app_data.path()).unwrap();
        assert!(own.exists() && elsewhere.exists());
    }

    #[cfg(unix)]
    #[test]
    fn only_this_user_can_enter_it_and_a_link_is_not_followed() {
        use std::os::unix::fs::{symlink, PermissionsExt};

        let app_data = tempfile::tempdir().unwrap();
        let opened = make(app_data.path()).unwrap();
        let mode = fs::metadata(&opened).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700);

        let documents = app_data.path().join("documents");
        fs::create_dir(&documents).unwrap();
        fs::write(documents.join("letter.txt"), "mine").unwrap();
        let link = app_data.path().join(ROOT).join("opened-link");
        symlink(&documents, &link).unwrap();
        symlink(&documents, opened.join("documents")).unwrap();
        assert!(remove(app_data.path(), &text(&link), true).is_err());
        clean(app_data.path()).unwrap();
        assert!(!opened.exists());
        assert!(documents.join("letter.txt").exists());
    }

    #[cfg(unix)]
    #[test]
    fn a_folder_that_stays_is_named_and_does_not_stop_the_rest() {
        use std::os::unix::fs::PermissionsExt;

        let app_data = tempfile::tempdir().unwrap();
        let (stuck, other) = (
            make(app_data.path()).unwrap(),
            make(app_data.path()).unwrap(),
        );
        fs::write(stuck.join("work.endstate"), "readable").unwrap();
        fs::set_permissions(&stuck, fs::Permissions::from_mode(0o500)).unwrap();
        // The superuser can delete it all the same.
        let can_write = File::create(stuck.join("probe")).is_ok();
        let left = clean(app_data.path()).unwrap();
        if !can_write {
            assert_eq!(left.failed, [stuck.clone()]);
            fs::set_permissions(&stuck, fs::Permissions::from_mode(0o700)).unwrap();
        }
        assert!(!other.exists());
    }
}
