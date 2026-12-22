//! Whether an AppImage can be updated where it lies.

use std::os::unix::fs::MetadataExt;
use std::path::Path;

const SET_GROUP_ID: u32 = 0o2000;
const GROUP_WRITE: u32 = 0o020;
const EVERYONE_WRITE: u32 = 0o002;

/// Whether the person who runs the app can replace this AppImage without help, and no other account
/// can put a file in its place meanwhile. The updater moves the running AppImage away and writes the
/// new one to the same name, so the folder has to be writable and has to belong to the person alone.
pub fn can_replace_in_place(appimage: &Path) -> bool {
    let Some(folder) = appimage.parent().filter(|_| appimage.is_file()) else {
        return false;
    };
    // An unnamed file is the honest test: a read-only disk and an access list show in no mode bit.
    // It also carries the account and the group that this person's files get.
    let (Ok(own), Ok(folder)) = (
        tempfile::tempfile_in(folder).and_then(|probe| probe.metadata()),
        folder.metadata(),
    ) else {
        return false;
    };
    // Many systems give each person a group of their own and make folders writable for it. A folder
    // that hands its group on to new files is one that a group shares.
    let shared_with_group = folder.mode() & GROUP_WRITE != 0
        && (folder.gid() != own.gid() || folder.mode() & SET_GROUP_ID != 0);
    folder.uid() == own.uid() && folder.mode() & EVERYONE_WRITE == 0 && !shared_with_group
}

#[cfg(test)]
mod tests {
    use super::can_replace_in_place;
    use std::fs::{create_dir, set_permissions, write, Permissions};
    use std::os::unix::fs::PermissionsExt;

    /// The answer for an AppImage in a folder of this person with this mode.
    fn answer_in_folder_with_mode(mode: u32) -> bool {
        let scratch = tempfile::tempdir().expect("temp dir");
        let folder = scratch.path().join("apps");
        create_dir(&folder).expect("folder");
        let appimage = folder.join("Endstate.AppImage");
        write(&appimage, "app").expect("file");
        set_permissions(&folder, Permissions::from_mode(mode)).expect("mode");
        let answer = can_replace_in_place(&appimage);
        set_permissions(&folder, Permissions::from_mode(0o700)).expect("mode for the cleanup");
        assert_eq!(
            std::fs::read_dir(&folder).expect("folder").count(),
            1,
            "the check left a file"
        );
        answer
    }

    #[test]
    fn a_folder_of_the_persons_own_takes_the_update() {
        for mode in [0o700, 0o755, 0o775] {
            assert!(answer_in_folder_with_mode(mode), "mode {mode:o}");
        }
    }

    #[test]
    fn a_folder_that_the_person_cannot_write_does_not() {
        assert!(!answer_in_folder_with_mode(0o555));
    }

    #[test]
    fn a_folder_that_other_accounts_can_write_does_not() {
        // For everyone, for everyone like /tmp, and shared by a group.
        for mode in [0o777, 0o1777, 0o2775] {
            assert!(!answer_in_folder_with_mode(mode), "mode {mode:o}");
        }
    }

    #[test]
    fn a_file_that_is_not_there_does_not() {
        let scratch = tempfile::tempdir().expect("temp dir");
        assert!(!can_replace_in_place(
            &scratch.path().join("Endstate.AppImage")
        ));
    }
}
