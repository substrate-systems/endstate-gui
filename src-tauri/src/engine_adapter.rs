//! Engine Adapter Module (Tauri-coupled glue)
//!
//! The Tauri-FREE primitives (parse/run-id/result helpers, run-state, the
//! engine-path resolver, errors) now live in `endstate_engine_core::engine` and
//! are re-exported below so existing `crate::engine_adapter::*` call sites keep
//! working. What remains here is only the code that genuinely needs Tauri:
//! `cancel_engine` (which emits via `AppHandle`) and the production
//! `build_bundled_command` (which resolves `ENDSTATE_ROOT` from the Tauri
//! resource directory).
//!
//! The dev HTTP bridge that used to live in-process was extracted to the
//! standalone `endstate-dev-bridge` binary (no tao/wry/webview2-com), removing
//! the native GUI layer responsible for the intermittent 0xc0000374 crash.

use serde_json::Value;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter};

// Re-export the shared, Tauri-free primitives so the app crate's existing
// `crate::engine_adapter::*` paths resolve unchanged.
pub use endstate_engine_core::engine::{
    create_cancelled_result, create_fallback_result, create_run_state, extract_command_name_pub,
    generate_run_id, inject_run_id, is_result_event, is_run_active, parse_line,
    parse_line_with_run_id, EngineError, SharedRunState, EVENT_CHANNEL,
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

/// Emit an event to both Tauri and the (in-process) broadcaster.
fn emit_event(app: &AppHandle, broadcaster: &EventBroadcaster, event: &Value) {
    let _ = app.emit(EVENT_CHANNEL, event);
    if let Ok(json) = serde_json::to_string(event) {
        broadcaster.send(&json);
    }
}

use endstate_engine_core::broadcast::EventBroadcaster;

/// Cancel the currently running engine process, emitting any warning via Tauri.
pub fn cancel_engine(
    app: &AppHandle,
    run_state: &SharedRunState,
    broadcaster: &EventBroadcaster,
) -> Result<(), EngineError> {
    let mut state = run_state.lock();

    if state.run_id.is_none() {
        return Err(EngineError {
            code: "NO_RUN_ACTIVE".to_string(),
            message: "No run is currently active to cancel.".to_string(),
        });
    }

    state.cancel_requested.store(true, Ordering::SeqCst);

    if let Some(ref mut child) = state.child {
        if let Err(e) = child.kill() {
            if e.kind() != std::io::ErrorKind::InvalidInput {
                let run_id = state.run_id.clone().unwrap_or_default();
                let log_event = serde_json::json!({
                    "type": "log",
                    "level": "warn",
                    "message": format!("Failed to kill process: {}", e),
                    "runId": run_id
                });
                emit_event(app, broadcaster, &log_event);
            }
        }
    }

    Ok(())
}
