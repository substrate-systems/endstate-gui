//! Tauri-free engine adapter primitives.
//!
//! The shared run-state and a Tauri-free engine-path resolver. They were lifted out of
//! the app crate's `engine_adapter.rs` so both the Tauri app and the standalone dev
//! bridge share one implementation with no `tauri`/`tao`/`wry` linkage.

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;

// Keep the legacy Windows filename for existing installations. The names sit outside the
// per-platform constants below so a test on any host checks them against tauri.conf.json.
#[cfg(any(windows, test))]
const WINDOWS_X64_SIDECARS: &[&str] = &["endstate-x86_64-pc-windows-msvc.exe", "endstate.exe"];
#[cfg(all(windows, target_arch = "x86_64"))]
const SIDECAR_CANDIDATES: &[&str] = WINDOWS_X64_SIDECARS;
#[cfg(all(windows, not(target_arch = "x86_64")))]
const SIDECAR_CANDIDATES: &[&str] = &["endstate.exe"];
// A deb installs its sidecar into /usr/bin, where `endstate` would shadow a CLI
// install of the engine. Keep these names in step with scripts/engine-target.cjs
// and the externalBin entry of src-tauri/tauri.linux.conf.json.
#[cfg(target_os = "linux")]
const SIDECAR_CANDIDATES: &[&str] = &["endstate-engine"];
#[cfg(all(unix, not(target_os = "linux")))]
const SIDECAR_CANDIDATES: &[&str] = &["endstate"];

/// Error type for engine adapter operations
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineError {
    pub code: String,
    pub message: String,
}

impl std::fmt::Display for EngineError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl From<std::io::Error> for EngineError {
    fn from(err: std::io::Error) -> Self {
        let code = match err.kind() {
            std::io::ErrorKind::NotFound => "CLI_NOT_FOUND",
            std::io::ErrorKind::PermissionDenied => "PERMISSION_DENIED",
            _ => "EXEC_FAILED",
        };
        EngineError {
            code: code.to_string(),
            message: format!("Failed to execute endstate: {}", err),
        }
    }
}

fn executable_directory() -> Result<PathBuf, EngineError> {
    std::env::current_exe()
        .map_err(|e| EngineError {
            code: "EXE_DIR_ERROR".to_string(),
            message: format!("Failed to resolve executable directory: {}", e),
        })?
        .parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| EngineError {
            code: "EXE_DIR_ERROR".to_string(),
            message: "Failed to get parent directory of executable".to_string(),
        })
}

fn resolve_sidecar(exe_dir: &Path) -> Result<PathBuf, EngineError> {
    SIDECAR_CANDIDATES
        .iter()
        .map(|name| exe_dir.join(name))
        .find(|path| path.is_file())
        .ok_or_else(|| {
            let searched: Vec<_> = SIDECAR_CANDIDATES
                .iter()
                .map(|name| exe_dir.join(name).display().to_string())
                .collect();
            EngineError {
                code: "BUNDLED_ENGINE_NOT_FOUND".to_string(),
                message: format!(
                    "Bundled engine not found. Searched: {}",
                    searched.join(", ")
                ),
            }
        })
}

/// Resolve the dev bridge's sidecar and engine resource root, including its
/// explicit environment overrides.
pub fn resolve_engine_path() -> Result<(PathBuf, PathBuf), EngineError> {
    let exe_dir = executable_directory()?;
    let sidecar_path = if let Some(path) = std::env::var_os("ENDSTATE_ENGINE_PATH") {
        let path = PathBuf::from(path);
        if !path.is_file() {
            return Err(EngineError {
                code: "BUNDLED_ENGINE_NOT_FOUND".to_string(),
                message: format!("ENDSTATE_ENGINE_PATH is not a file: {}", path.display()),
            });
        }
        path
    } else {
        resolve_sidecar(&exe_dir)?
    };
    let endstate_root = std::env::var_os("ENDSTATE_ROOT")
        .map(PathBuf::from)
        .unwrap_or_else(|| exe_dir.join("engine"));
    Ok((sidecar_path, endstate_root))
}

/// Build a command for the dev bridge's sidecar.
pub fn build_bundled_command(args: &[String]) -> Result<Command, EngineError> {
    let (sidecar_path, endstate_root) = resolve_engine_path()?;
    Ok(sidecar_command(&sidecar_path, &endstate_root, args))
}

/// Build a command for Tauri's installed sidecar and its separate resource directory.
pub fn build_packaged_command(
    resource_dir: &Path,
    args: &[String],
) -> Result<Command, EngineError> {
    let sidecar_path = resolve_sidecar(&executable_directory()?)?;
    Ok(sidecar_command(
        &sidecar_path,
        &resource_dir.join("engine"),
        args,
    ))
}

fn sidecar_command(sidecar_path: &Path, endstate_root: &Path, args: &[String]) -> Command {
    let mut cmd = crate::cmd::build_engine_command(sidecar_path, args);
    cmd.env("ENDSTATE_ROOT", endstate_root);
    cmd
}

/// Shared state for `engine_is_running`, the dev bridge's availability probe.
///
/// No engine run registers here: runs go through `run_endstate_streaming`, which owns its child
/// process, so the host has no handle to stop one. Add the child here only together with a stop
/// that is proven safe for each command it can reach.
#[derive(Default)]
pub struct RunState {
    /// The current run ID (if a run is active)
    pub run_id: Option<String>,
}

/// Global run state protected by a mutex
pub type SharedRunState = Arc<Mutex<RunState>>;

/// Create a new shared run state
pub fn create_run_state() -> SharedRunState {
    Arc::new(Mutex::new(RunState::default()))
}

/// Check if a run is currently active.
pub fn is_run_active(run_state: &SharedRunState) -> bool {
    run_state.lock().run_id.is_some()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn concurrent_run_state_lock_does_not_panic() {
        let rs = create_run_state();
        let c = rs.clone();
        let h = std::thread::spawn(move || {
            for _ in 0..50 {
                let _ = is_run_active(&c);
            }
        });
        for _ in 0..50 {
            let _ = is_run_active(&rs);
        }
        h.join().unwrap();
    }

    // A rename on either side ships an app that cannot find its engine, and nothing else would notice.
    #[cfg(target_os = "linux")]
    #[test]
    fn the_linux_sidecar_name_is_the_one_tauri_stages() {
        let config: Value =
            serde_json::from_str(include_str!("../../tauri.linux.conf.json")).unwrap();
        let staged = format!("binaries/{}", SIDECAR_CANDIDATES[0]);
        assert_eq!(config["bundle"]["externalBin"], serde_json::json!([staged]));
    }

    // The same guard for Windows: Tauri stages `<externalBin>-<target triple>.exe` and installs it as `<externalBin>.exe`.
    #[test]
    fn the_windows_sidecar_names_are_the_ones_tauri_stages_and_installs() {
        let config: Value = serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let entry = config["bundle"]["externalBin"][0].as_str().unwrap();
        let name = entry.rsplit('/').next().unwrap();
        assert_eq!(
            WINDOWS_X64_SIDECARS,
            [
                format!("{name}-x86_64-pc-windows-msvc.exe"),
                format!("{name}.exe")
            ]
        );
    }

    #[cfg(unix)]
    #[test]
    fn launches_the_unix_sidecar_with_resources_outside_the_executable_directory() {
        use std::{fs, os::unix::fs::PermissionsExt};

        let package = tempfile::tempdir().unwrap();
        let executable_directory = package.path().join("bin");
        let resources = package.path().join("resources with spaces").join("engine");
        fs::create_dir(&executable_directory).unwrap();
        fs::create_dir_all(&resources).unwrap();
        fs::write(resources.join("SCHEMA_VERSION"), "3\n").unwrap();
        fs::write(
            executable_directory.join("endstate.exe"),
            b"Windows sidecar",
        )
        .unwrap();
        let unix_sidecar = executable_directory.join(SIDECAR_CANDIDATES[0]);
        fs::write(
            &unix_sidecar,
            b"#!/bin/sh\n[ \"$1\" = capabilities ] && [ \"$2\" = --json ] && cat \"$ENDSTATE_ROOT/SCHEMA_VERSION\"\n",
        )
        .unwrap();
        fs::set_permissions(&unix_sidecar, fs::Permissions::from_mode(0o755)).unwrap();

        let sidecar = resolve_sidecar(&executable_directory).unwrap();
        let args = ["capabilities".to_string(), "--json".to_string()];
        let result = sidecar_command(&sidecar, &resources, &args)
            .output()
            .unwrap();
        assert!(result.status.success());
        assert_eq!(result.stdout, b"3\n");
    }
}
