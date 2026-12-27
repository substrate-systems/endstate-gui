//! The environment of every child process the app starts: the engine, and the
//! opener (xdg-open, gio, kde-open) that starts a browser or file manager.
//!
//! An AppImage points the app's own loader and GTK runtime into its mount
//! (`APPDIR`) through environment variables. A host tool that inherits them
//! loads the mount's libraries instead of its own and fails, for example
//! flatpak and nix with exit 127 and "symbol lookup error". `host_command`
//! returns a command whose environment has those entries removed; the opener
//! also loses `APPDIR` and `APPIMAGE`, which only the engine reads. Outside an
//! AppImage nothing changes.

use std::ffi::OsStr;
use std::process::Command;

#[cfg(target_os = "linux")]
use std::ffi::OsString;
#[cfg(target_os = "linux")]
use std::path::{Path, PathBuf};

/// Variables that the AppImage hooks overwrite for the app's own GTK runtime,
/// so the host value is already gone and a child only gets the app's.
/// Source: apprun-hooks/linuxdeploy-plugin-gtk.sh, and the AppImageKit AppRun
/// for PYTHONHOME. The AppRun also prepends mount entries to PATH,
/// LD_LIBRARY_PATH, XDG_DATA_DIRS, PYTHONPATH, PERLLIB, QT_PLUGIN_PATH and
/// GST_PLUGIN_SYSTEM_PATH*; the entry filter below keeps the host's own
/// entries in those.
#[cfg(target_os = "linux")]
const APP_RUNTIME_VARIABLES: &[&str] = &[
    "GDK_BACKEND",
    "GTK_THEME",
    "GTK_DATA_PREFIX",
    "GTK_EXE_PREFIX",
    "GTK_PATH",
    "GTK_IM_MODULE_FILE",
    "GDK_PIXBUF_MODULE_FILE",
    "GIO_EXTRA_MODULES",
    "GI_TYPELIB_PATH",
    "GSETTINGS_SCHEMA_DIR",
    "PYTHONHOME",
    "PYTHONDONTWRITEBYTECODE",
];

/// The engine reads APPDIR to refuse a schedule that would point into the
/// mount, and APPIMAGE names the file to schedule instead. Nothing else needs them.
#[cfg(target_os = "linux")]
const ENGINE_ONLY_VARIABLES: &[&str] = &["APPDIR", "APPIMAGE"];

/// Which child the environment is cleaned for.
#[cfg(target_os = "linux")]
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Child {
    /// The engine: it reads APPDIR and APPIMAGE.
    Engine,
    /// A link or folder opener: it gets neither.
    Opener,
}

#[cfg(target_os = "linux")]
#[derive(Debug, PartialEq, Eq)]
enum EnvEdit {
    Set(OsString, OsString),
    Remove(OsString),
}

/// The mount roots this process runs from, empty when it does not run from an
/// AppImage. APPDIR alone is not proof: a stray value in a terminal or a
/// script would otherwise strip the host's PATH and GTK settings from the
/// engine. The test is the engine's own: the executable lies under APPDIR,
/// compared as resolved paths. `roots` holds APPDIR as the runtime exports it
/// and its resolved form; the AppRun builds its entries from the latter.
#[cfg(target_os = "linux")]
fn mount_roots(appdir: &Path, exe: Option<&Path>) -> Vec<PathBuf> {
    let Some(exe) = exe else {
        return Vec::new();
    };
    let exe = exe.canonicalize().unwrap_or_else(|_| exe.to_path_buf());
    let mut roots = vec![appdir.to_path_buf()];
    if let Ok(resolved) = appdir.canonicalize() {
        if resolved != appdir {
            roots.push(resolved);
        }
    }
    if roots.iter().any(|root| exe.starts_with(root)) {
        roots
    } else {
        Vec::new()
    }
}

/// The edits that take every AppImage entry out of `env`. Entries are compared
/// as paths, so `<APPDIR>//usr/lib` and `<APPDIR>/usr/lib/` match and
/// `<APPDIR>-other/lib` does not.
#[cfg(target_os = "linux")]
fn appimage_env_edits(
    roots: &[PathBuf],
    env: &[(OsString, OsString)],
    child: Child,
) -> Vec<EnvEdit> {
    // An empty or root APPDIR would match every path, and remove the whole environment.
    let roots: Vec<&Path> = roots
        .iter()
        .map(PathBuf::as_path)
        .filter(|root| {
            root.is_absolute()
                && root
                    .components()
                    .any(|part| matches!(part, std::path::Component::Normal(_)))
        })
        .collect();
    if roots.is_empty() {
        return Vec::new();
    }

    let mut edits = Vec::new();
    for (name, value) in env {
        if ENGINE_ONLY_VARIABLES
            .iter()
            .any(|engine_only| OsStr::new(engine_only) == name)
        {
            if child == Child::Opener {
                edits.push(EnvEdit::Remove(name.clone()));
            }
            continue;
        }
        if APP_RUNTIME_VARIABLES
            .iter()
            .any(|runtime| OsStr::new(runtime) == name)
        {
            edits.push(EnvEdit::Remove(name.clone()));
            continue;
        }
        let entries: Vec<PathBuf> = std::env::split_paths(value).collect();
        let under_mount = |entry: &PathBuf| roots.iter().any(|root| entry.starts_with(root));
        if !entries.iter().any(under_mount) {
            continue;
        }
        // The AppRun joins `<mount entries>:<host value>`, which leaves an empty
        // entry when the host value was unset. An empty PATH or LD_LIBRARY_PATH
        // entry means the working directory, so it goes too.
        let kept: Vec<PathBuf> = entries
            .into_iter()
            .filter(|entry| !entry.as_os_str().is_empty() && !under_mount(entry))
            .collect();
        match std::env::join_paths(&kept) {
            Ok(joined) if !kept.is_empty() => edits.push(EnvEdit::Set(name.clone(), joined)),
            // Nothing of the host's is left, or an entry cannot be joined back.
            _ => edits.push(EnvEdit::Remove(name.clone())),
        }
    }
    edits
}

#[cfg(target_os = "linux")]
fn apply_edits(cmd: &mut Command, edits: Vec<EnvEdit>) {
    for edit in edits {
        match edit {
            EnvEdit::Set(name, value) => cmd.env(name, value),
            EnvEdit::Remove(name) => cmd.env_remove(name),
        };
    }
}

/// Whether this process runs from an AppImage. APPIMAGE alone is not proof: every program that an
/// AppImage starts inherits it, and it then names that other AppImage.
#[cfg(target_os = "linux")]
pub fn runs_from_appimage() -> bool {
    std::env::var_os("APPDIR").is_some_and(|appdir| {
        is_appimage_of(Path::new(&appdir), std::env::current_exe().ok().as_deref())
    })
}

#[cfg(target_os = "linux")]
fn is_appimage_of(appdir: &Path, exe: Option<&Path>) -> bool {
    appdir.is_absolute() && appdir.parent().is_some() && !mount_roots(appdir, exe).is_empty()
}

/// Take the AppImage entries out of the environment `cmd` will inherit, when
/// this process runs from an AppImage. Set a variable the child needs, such as
/// ENDSTATE_ROOT, after this call: an explicit value always wins.
#[cfg(target_os = "linux")]
pub fn clean_environment(cmd: &mut Command, child: Child) {
    let Some(appdir) = std::env::var_os("APPDIR") else {
        return;
    };
    let exe = std::env::current_exe().ok();
    let roots = mount_roots(Path::new(&appdir), exe.as_deref());
    let env: Vec<_> = std::env::vars_os().collect();
    apply_edits(cmd, appimage_env_edits(&roots, &env, child));
}

/// A command for the engine, without the AppImage entries in its environment.
/// Outside an AppImage, and on Windows and macOS, it is plain `Command::new`.
pub fn host_command(program: impl AsRef<OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(target_os = "linux")]
    clean_environment(&mut cmd, Child::Engine);
    cmd
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    const MOUNT: &str = "/tmp/.mount_Endstabc123";

    fn env(pairs: &[(&str, String)]) -> Vec<(OsString, OsString)> {
        pairs
            .iter()
            .map(|(name, value)| (OsString::from(name), OsString::from(value)))
            .collect()
    }

    #[test]
    fn only_a_program_in_the_mount_runs_from_the_appimage() {
        let is_appimage =
            |appdir: &str, exe: Option<&str>| is_appimage_of(Path::new(appdir), exe.map(Path::new));
        let mounted = format!("{MOUNT}/usr/bin/endstate-gui");
        assert!(is_appimage(MOUNT, Some(&mounted)));
        // An installed app that the AppImage of another program started.
        assert!(!is_appimage(
            "/tmp/.mount_Browser1",
            Some("/usr/bin/endstate-gui")
        ));
        assert!(!is_appimage("/", Some("/usr/bin/endstate-gui")));
        assert!(!is_appimage("", Some("/usr/bin/endstate-gui")));
        assert!(!is_appimage(MOUNT, None));
    }

    /// What an AppImage launch from a desktop session exports, as seen on a real run.
    fn appimage_env() -> Vec<(OsString, OsString)> {
        env(&[
            ("APPDIR", MOUNT.into()),
            ("APPIMAGE", "/home/someone/Apps/Endstate.AppImage".into()),
            ("HOME", "/home/someone".into()),
            (
                "PATH",
                format!("{MOUNT}/usr/bin/:{MOUNT}/usr/sbin/:{MOUNT}/bin/:/usr/local/bin:/usr/bin"),
            ),
            (
                "LD_LIBRARY_PATH",
                format!("{MOUNT}/usr/lib/:{MOUNT}/usr/lib/x86_64-linux-gnu/:{MOUNT}/lib64/:{MOUNT}/usr/lib"),
            ),
            (
                "XDG_DATA_DIRS",
                format!("{MOUNT}/usr/share/:{MOUNT}/usr/share:/usr/share:"),
            ),
            (
                "GST_PLUGIN_SYSTEM_PATH_1_0",
                format!("{MOUNT}/usr/lib/gstreamer-1.0:"),
            ),
            (
                "GSETTINGS_SCHEMA_DIR",
                format!("{MOUNT}/usr/share/glib-2.0/schemas/:{MOUNT}//usr/share/glib-2.0/schemas"),
            ),
            ("GTK_PATH", format!("{MOUNT}//usr/lib/gtk-3.0")),
            ("GTK_THEME", "Adwaita:light".into()),
            ("GDK_BACKEND", "x11".into()),
            ("PYTHONHOME", format!("{MOUNT}/usr/")),
            ("PYTHONPATH", format!("{MOUNT}/usr/share/pyshared/:")),
            ("PERLLIB", format!("{MOUNT}/usr/share/perl5/:/opt/perl")),
            ("LANG", "en_US.UTF-8".into()),
        ])
    }

    fn roots() -> Vec<PathBuf> {
        vec![PathBuf::from(MOUNT)]
    }

    /// The child's environment after the edits, as `env` prints it.
    fn child_env(start: &[(OsString, OsString)], edits: Vec<EnvEdit>) -> Vec<String> {
        let mut cmd = Command::new("env");
        cmd.env_clear().envs(start.iter().cloned());
        apply_edits(&mut cmd, edits);
        let output = cmd.output().expect("run env");
        assert!(output.status.success());
        String::from_utf8(output.stdout)
            .unwrap()
            .lines()
            .map(str::to_owned)
            .collect()
    }

    #[test]
    fn a_child_sees_no_entry_of_the_mount_and_keeps_the_hosts_own() {
        let start = appimage_env();
        let child = child_env(&start, appimage_env_edits(&roots(), &start, Child::Engine));

        assert!(
            child
                .iter()
                .all(|line| !line.contains(MOUNT) || line.starts_with("APPDIR=")),
            "mount entry left in {child:?}"
        );
        for expected in [
            "PATH=/usr/local/bin:/usr/bin",
            "XDG_DATA_DIRS=/usr/share",
            "PERLLIB=/opt/perl",
            "APPDIR=/tmp/.mount_Endstabc123",
            "APPIMAGE=/home/someone/Apps/Endstate.AppImage",
            "HOME=/home/someone",
            "LANG=en_US.UTF-8",
        ] {
            assert!(
                child.iter().any(|line| line == expected),
                "{expected} missing from {child:?}"
            );
        }
    }

    #[test]
    fn a_variable_with_nothing_left_of_the_hosts_is_unset() {
        let start = appimage_env();
        let child = child_env(&start, appimage_env_edits(&roots(), &start, Child::Engine));
        let names: Vec<&str> = child
            .iter()
            .filter_map(|line| line.split('=').next())
            .collect();
        for gone in [
            "LD_LIBRARY_PATH",
            "GST_PLUGIN_SYSTEM_PATH_1_0",
            "PYTHONPATH",
            "GSETTINGS_SCHEMA_DIR",
            "GTK_PATH",
            "PYTHONHOME",
            // Set by the hook for the app's own GTK, with no mount path in the value.
            "GTK_THEME",
            "GDK_BACKEND",
        ] {
            assert!(!names.contains(&gone), "{gone} still set in {child:?}");
        }
    }

    #[test]
    fn a_path_beside_the_mount_is_not_under_it() {
        let start = env(&[
            ("APPDIR", MOUNT.into()),
            ("LD_LIBRARY_PATH", format!("{MOUNT}-other/lib:{MOUNT}/lib")),
        ]);
        let child = child_env(&start, appimage_env_edits(&roots(), &start, Child::Engine));
        assert!(child
            .iter()
            .any(|line| line == "LD_LIBRARY_PATH=/tmp/.mount_Endstabc123-other/lib"));
    }

    #[test]
    fn the_resolved_mount_counts_when_apprun_built_its_entries_from_it() {
        let start = env(&[
            ("APPDIR", "/tmp/link/.mount_X".into()),
            ("PATH", "/real/.mount_X/usr/bin/:/usr/bin".into()),
        ]);
        let both = [
            PathBuf::from("/tmp/link/.mount_X"),
            PathBuf::from("/real/.mount_X"),
        ];
        let child = child_env(&start, appimage_env_edits(&both, &start, Child::Engine));
        assert!(child.iter().any(|line| line == "PATH=/usr/bin"));
    }

    #[test]
    fn outside_an_appimage_nothing_changes() {
        let start = env(&[
            ("PATH", "/usr/local/bin:/usr/bin".into()),
            ("GDK_BACKEND", "wayland".into()),
            ("GTK_THEME", "Breeze".into()),
        ]);
        assert!(appimage_env_edits(&[], &start, Child::Engine).is_empty());
    }

    #[test]
    fn an_empty_or_root_appdir_cannot_clear_the_environment() {
        let start = env(&[("PATH", "/usr/bin".into()), ("GDK_BACKEND", "x11".into())]);
        for bad in ["", "/", "relative/mount"] {
            assert!(appimage_env_edits(&[PathBuf::from(bad)], &start, Child::Engine).is_empty());
        }
    }

    #[test]
    fn the_opener_loses_the_variables_only_the_engine_reads() {
        let start = appimage_env();
        let child = child_env(&start, appimage_env_edits(&roots(), &start, Child::Opener));
        let names: Vec<&str> = child
            .iter()
            .filter_map(|line| line.split('=').next())
            .collect();
        for gone in ["APPDIR", "APPIMAGE"] {
            assert!(!names.contains(&gone), "{gone} still set in {child:?}");
        }
        for kept in ["PATH=/usr/local/bin:/usr/bin", "HOME=/home/someone"] {
            assert!(
                child.iter().any(|line| line == kept),
                "{kept} missing from {child:?}"
            );
        }
    }

    #[test]
    fn a_stray_appdir_outside_an_appimage_cleans_nothing() {
        // The probe: APPDIR exported in a terminal, the executable elsewhere.
        let exe = std::env::current_exe().expect("current exe");
        assert!(mount_roots(Path::new("/opt/not-the-mount"), Some(&exe)).is_empty());
        assert!(mount_roots(Path::new(MOUNT), None).is_empty());
    }

    #[test]
    fn the_mount_counts_only_when_the_executable_runs_from_it() {
        let mount = tempfile::tempdir().expect("mount");
        let exe = mount.path().join("usr/bin/endstate-gui");
        std::fs::create_dir_all(exe.parent().unwrap()).expect("bin dir");
        std::fs::write(&exe, "").expect("exe");
        let sibling = tempfile::tempdir().expect("sibling");
        std::fs::write(sibling.path().join("endstate-gui"), "").expect("sibling exe");

        assert!(!mount_roots(mount.path(), Some(&exe)).is_empty());
        assert!(mount_roots(mount.path(), Some(&sibling.path().join("endstate-gui"))).is_empty());
        // A mount reached through a symlink still holds the executable.
        let link = sibling.path().join("link");
        std::os::unix::fs::symlink(mount.path(), &link).expect("symlink");
        assert!(!mount_roots(&link, Some(&exe)).is_empty());
    }
}
