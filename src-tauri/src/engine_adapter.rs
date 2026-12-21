//! Engine Adapter Module (Tauri-coupled glue)
//!
//! The Tauri-FREE primitives (run-state, the engine-path resolver, errors) now
//! live in `endstate_engine_core::engine` and are re-exported below so existing
//! `crate::engine_adapter::*` call sites keep working. What remains here is only
//! the code that genuinely needs Tauri: the production `build_bundled_command`
//! (which resolves `ENDSTATE_ROOT` from the Tauri resource directory).
//!
//! The dev HTTP bridge that used to live in-process was extracted to the
//! standalone `endstate-dev-bridge` binary (no tao/wry/webview2-com), removing
//! the native GUI layer responsible for the intermittent 0xc0000374 crash.

use tauri::AppHandle;

// Re-export the shared, Tauri-free primitives so the app crate's existing
// `crate::engine_adapter::*` paths resolve unchanged.
pub use endstate_engine_core::engine::{
    create_run_state, is_run_active, EngineError, SharedRunState,
};

/// Build a `Command` for the bundled sidecar binary (production / Tauri path).
///
/// Resolve the catalogue through Tauri because its resources can live outside
/// the executable directory. Linux and macOS bundles keep run state separately.
pub fn build_bundled_command(
    app: &AppHandle,
    args: &[String],
) -> Result<std::process::Command, EngineError> {
    use tauri::Manager;

    let resource_dir = app.path().resource_dir().map_err(|e| EngineError {
        code: "RESOURCE_DIR_ERROR".to_string(),
        message: format!("Failed to resolve resource directory: {}", e),
    })?;
    let command = endstate_engine_core::engine::build_packaged_command(&resource_dir, args)?;

    #[cfg(any(target_os = "linux", target_os = "macos"))]
    let command = {
        let mut command = command;
        if std::env::var_os("ENDSTATE_STATE_ROOT").is_none_or(|path| path.is_empty()) {
            // Share the CLI's user state location so both clients see the same generations.
            #[cfg(target_os = "linux")]
            let state_dir = dirs::state_dir().map(|directory| directory.join("endstate"));
            #[cfg(target_os = "macos")]
            let state_dir =
                dirs::data_local_dir().map(|directory| directory.join("Endstate/state"));
            let state_dir = state_dir.ok_or_else(|| EngineError {
                code: "STATE_DIR_ERROR".to_string(),
                message: "Failed to resolve the user state directory".to_string(),
            })?;
            command.env("ENDSTATE_STATE_ROOT", state_dir);
        }
        command
    };

    Ok(command)
}
