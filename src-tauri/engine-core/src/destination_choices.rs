use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};

// The engine's choices reader accepts files up to one MiB.
const MAX_FILE_BYTES: u64 = 1 << 20;

#[derive(Deserialize, Serialize)]
struct ChoicesFile {
    version: u8,
    target: String,
    apps: BTreeMap<String, Value>,
}

#[derive(Serialize)]
pub struct SavedChoices {
    pub apps: BTreeMap<String, Value>,
    pub path: Option<PathBuf>,
}

pub fn destination_choices(
    app_data: &Path,
    profile_key: &str,
    apps: Option<BTreeMap<String, Value>>,
) -> Result<SavedChoices, String> {
    if profile_key.len() != 64 || !profile_key.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Invalid setup profile key.".into());
    }
    let target = match std::env::consts::OS {
        "macos" => "darwin",
        "windows" => "windows",
        "linux" => "linux",
        _ => return Err("Destination choices are unavailable on this platform.".into()),
    };
    let directory = app_data.join("destination-choices").join(target);
    let path = directory.join(format!("{profile_key}.json"));
    let apps = match apps {
        Some(apps) => {
            let file = ChoicesFile {
                version: 1,
                target: target.into(),
                apps,
            };
            let bytes = serde_json::to_vec(&file).map_err(|error| error.to_string())?;
            if bytes.len() as u64 > MAX_FILE_BYTES {
                return Err("The destination choices file is too large.".into());
            }
            fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
            // Replace the previous file only after the new choices have been written.
            let mut temp =
                tempfile::NamedTempFile::new_in(&directory).map_err(|error| error.to_string())?;
            temp.write_all(&bytes).map_err(|error| error.to_string())?;
            temp.persist(&path).map_err(|error| error.to_string())?;
            file.apps
        }
        None => match File::open(&path) {
            Ok(file) => {
                let mut bytes = Vec::new();
                file.take(MAX_FILE_BYTES + 1)
                    .read_to_end(&mut bytes)
                    .map_err(|error| error.to_string())?;
                if bytes.len() as u64 > MAX_FILE_BYTES {
                    return Err("The destination choices file is too large.".into());
                }
                let file: ChoicesFile =
                    serde_json::from_slice(&bytes).map_err(|error| error.to_string())?;
                if file.version != 1 || file.target != target {
                    return Err("Saved choices belong to a different destination.".into());
                }
                file.apps
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => BTreeMap::new(),
            Err(error) => return Err(error.to_string()),
        },
    };
    Ok(SavedChoices {
        path: (!apps.is_empty()).then_some(path),
        apps,
    })
}

#[cfg(all(
    test,
    any(target_os = "linux", target_os = "macos", target_os = "windows")
))]
mod tests {
    use super::*;

    #[test]
    fn keeps_choices_private_to_the_destination_profile_and_clears_the_cli_argument() {
        let directory = tempfile::tempdir().unwrap();
        let first = "a".repeat(64);
        let other = "b".repeat(64);
        let app = "winget:Example.Editor";
        let choice = serde_json::json!({ "alternative": "alternate-editor" });
        let saved = destination_choices(
            directory.path(),
            &first,
            Some(BTreeMap::from([(app.into(), choice.clone())])),
        )
        .unwrap();
        let path = saved.path.unwrap();
        assert!(path.starts_with(directory.path().join("destination-choices")));
        let on_disk: ChoicesFile = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
        assert_eq!(on_disk.version, 1);
        assert_eq!(on_disk.apps[app], choice);
        assert_eq!(
            destination_choices(directory.path(), &first, None)
                .unwrap()
                .apps[app],
            choice
        );
        assert!(destination_choices(directory.path(), &other, None)
            .unwrap()
            .path
            .is_none());
        destination_choices(directory.path(), &first, Some(BTreeMap::new())).unwrap();
        assert!(destination_choices(directory.path(), &first, None)
            .unwrap()
            .path
            .is_none());
    }
}
