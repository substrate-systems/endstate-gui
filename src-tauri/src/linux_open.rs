use std::{
    collections::HashSet,
    fs, io,
    path::{Path, PathBuf},
};

#[cfg(not(debug_assertions))]
const SCHEME: &str = "endstate";
const SCHEME_MIME: &str = "x-scheme-handler/endstate";

fn desktop_fields(entry: &str) -> impl Iterator<Item = &str> {
    entry
        .lines()
        .map(str::trim)
        .skip_while(|line| *line != "[Desktop Entry]")
        .skip(1)
        .take_while(|line| !line.starts_with('['))
}

fn handles_links(entry: &str) -> bool {
    let field = |key| desktop_fields(entry).find_map(|line| line.strip_prefix(key));
    field("Type=") == Some("Application")
        && field("Hidden=") != Some("true")
        && field("MimeType=").is_some_and(|types| types.split(';').any(|ty| ty == SCHEME_MIME))
        && field("Exec=").is_some_and(|exec| {
            exec.split_whitespace()
                .skip(1)
                .any(|arg| matches!(arg, "%u" | "%U"))
        })
}

fn owns_fallback(entry: &str, name: &str, executable: &Path, appimage: Option<&Path>) -> bool {
    // The pinned deep-link plugin writes this exact set of keys. It can reorder
    // them on update. An older AppImage entry names the image, not its mount.
    let Some(body) = entry.trim().strip_prefix("[Desktop Entry]\n") else {
        return false;
    };
    let fields: Vec<_> = body.lines().filter(|line| !line.is_empty()).collect();
    let expected_name = format!("Name={name}");
    let image_prefix = format!("{name}_");
    fields.len() == 6
        && fields.contains(&"Type=Application")
        && fields.contains(&expected_name.as_str())
        && fields.contains(&"Terminal=false")
        && fields.contains(&"NoDisplay=true")
        && fields.iter().any(|line| {
            line.strip_prefix("MimeType=")
                .is_some_and(|mime| mime.trim_end_matches(';') == SCHEME_MIME)
        })
        && fields.iter().any(|line| {
            line.strip_prefix("Exec=\"")
                .and_then(|exec| exec.strip_suffix("\" %u"))
                .map(Path::new)
                .is_some_and(|path| {
                    path == executable
                        || Some(path) == appimage
                        || (path.is_absolute()
                            && path.extension().is_some_and(|ext| ext == "AppImage")
                            && path
                                .file_name()
                                .and_then(|file| file.to_str())
                                .is_some_and(|file| file.starts_with(&image_prefix)))
                })
        })
}

#[derive(Debug, PartialEq, Eq)]
enum Registration {
    Keep,
    RegisterFallback,
    RefreshDatabase,
}

fn reconcile(
    user_apps: &Path,
    system_apps: impl IntoIterator<Item = PathBuf>,
    executable: &Path,
    appimage: Option<&Path>,
    name: &str,
) -> io::Result<Registration> {
    let Some(binary_name) = executable.file_name() else {
        return Ok(Registration::Keep);
    };
    let fallback = user_apps.join(format!("{}-handler.desktop", binary_name.to_string_lossy()));
    let (owned, available) = match fallback.symlink_metadata() {
        Ok(metadata) if metadata.is_file() => (
            fs::read_to_string(&fallback)
                .is_ok_and(|entry| owns_fallback(&entry, name, executable, appimage)),
            false,
        ),
        Err(error) if error.kind() == io::ErrorKind::NotFound => (false, true),
        _ => (false, false),
    };

    // Look past our previous default. Also recognize an entry installed by
    // a desktop integrator in the user's applications directory.
    let mut seen = HashSet::new();
    let installed = std::iter::once(user_apps.to_path_buf())
        .chain(system_apps)
        .flat_map(|dir| fs::read_dir(dir).into_iter().flatten().flatten())
        .any(|entry| {
            let path = entry.path();
            !(owned && path == fallback)
                && path.extension().is_some_and(|ext| ext == "desktop")
                && seen.insert(entry.file_name())
                && path.is_file()
                && fs::read_to_string(path).is_ok_and(|content| handles_links(&content))
        });

    if installed && owned {
        fs::remove_file(fallback)?;
        Ok(Registration::RefreshDatabase)
    } else if !installed && (owned || available) {
        Ok(Registration::RegisterFallback)
    } else {
        Ok(Registration::Keep)
    }
}

#[cfg(not(debug_assertions))]
pub(crate) fn register<R: tauri::Runtime>(app: &tauri::App<R>) {
    use tauri::Manager;
    use tauri_plugin_deep_link::DeepLinkExt;

    let (Ok(data_home), Ok(executable), Some(name)) = (
        app.path().data_dir(),
        tauri::utils::platform::current_exe(),
        app.config().product_name.as_deref(),
    ) else {
        return;
    };
    let data_dirs = std::env::var_os("XDG_DATA_DIRS")
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "/usr/local/share:/usr/share".into());
    let system_apps = std::env::split_paths(&data_dirs)
        .filter(|path| path.is_absolute())
        .map(|path| path.join("applications"));
    let user_apps = data_home.join("applications");
    let env = app.env();
    let appimage = env.appimage.as_deref().map(Path::new);
    match reconcile(&user_apps, system_apps, &executable, appimage, name) {
        Ok(Registration::RegisterFallback) => {
            let _ = app.deep_link().register(SCHEME);
        }
        Ok(Registration::RefreshDatabase) => {
            let _ = std::process::Command::new("update-desktop-database")
                .arg(user_apps)
                .status();
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = "/usr/bin/endstate-gui";
    const INSTALLED: &str =
        "[Desktop Entry]\nType=Application\nExec=endstate-gui %u\nMimeType=x-scheme-handler/endstate;application/x-endstate;\n";
    const LEGACY: &str = "[Desktop Entry]\nType=Application\nName=Endstate\nExec=\"/portable Café/Endstate_release_amd64.AppImage\" %u\nTerminal=false\nMimeType=x-scheme-handler/endstate\nNoDisplay=true\n";

    struct Fixture(PathBuf);

    impl Fixture {
        fn new() -> Self {
            let nonce = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let root =
                std::env::temp_dir().join(format!("endstate-open-{}-{nonce}", std::process::id()));
            fs::create_dir_all(root.join("user")).unwrap();
            fs::create_dir(root.join("system")).unwrap();
            Self(root)
        }

        fn fallback(&self) -> PathBuf {
            self.0.join("user/endstate-gui-handler.desktop")
        }

        fn reconcile(&self) -> Registration {
            reconcile(
                &self.0.join("user"),
                [self.0.join("system")],
                Path::new(EXE),
                None,
                "Endstate",
            )
            .unwrap()
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn installed_entry_prevents_a_fallback_and_replaces_the_old_one() {
        let fixture = Fixture::new();
        fs::write(fixture.0.join("system/Endstate.desktop"), INSTALLED).unwrap();
        assert_eq!(fixture.reconcile(), Registration::Keep);
        assert!(!fixture.fallback().exists());

        fs::write(fixture.fallback(), LEGACY).unwrap();
        assert_eq!(fixture.reconcile(), Registration::RefreshDatabase);
        assert!(!fixture.fallback().exists());
    }

    #[test]
    fn fallback_is_available_without_a_working_installed_entry() {
        let fixture = Fixture::new();
        assert_eq!(fixture.reconcile(), Registration::RegisterFallback);
        fs::write(
            fixture.0.join("system/Endstate.desktop"),
            INSTALLED.replace(" %u", ""),
        )
        .unwrap();
        assert_eq!(fixture.reconcile(), Registration::RegisterFallback);

        fs::write(fixture.0.join("user/integrated.desktop"), INSTALLED).unwrap();
        assert_eq!(fixture.reconcile(), Registration::Keep);
    }

    #[test]
    fn an_unowned_entry_at_the_fallback_path_is_left_alone() {
        let fixture = Fixture::new();
        let other = LEGACY.replace("Endstate_release_amd64.AppImage", "other.AppImage");
        fs::write(fixture.fallback(), &other).unwrap();
        assert_eq!(fixture.reconcile(), Registration::Keep);
        fs::write(fixture.0.join("system/Endstate.desktop"), INSTALLED).unwrap();
        assert_eq!(fixture.reconcile(), Registration::Keep);
        assert_eq!(fs::read_to_string(fixture.fallback()).unwrap(), other);
    }
}
