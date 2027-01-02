//! Endstate GUI - Tauri Backend
//!
//! This module provides the Rust backend for Endstate GUI, handling CLI execution
//! via std::process::Command and exposing results to the frontend via Tauri commands.

// Thin re-export shims over endstate-engine-core (shared with the standalone
// endstate-dev-bridge binary). The in-process dev_server was removed — the
// bridge now runs as a separate non-Tauri process.
mod at_end;
pub(crate) mod cmd_impl;
mod engine_adapter;
mod event_broadcast;
#[cfg(debug_assertions)]
mod log_text;

use engine_adapter::{create_run_state, SharedRunState};
use event_broadcast::EventBroadcaster;
use serde::{Deserialize, Serialize};
use std::fs;
use tauri::{AppHandle, Emitter, Manager, State};

/// Result of CLI execution returned to the frontend.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecResult {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
}

/// Error type for CLI execution failures.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecError {
    pub code: String,
    pub message: String,
}

impl From<std::io::Error> for ExecError {
    fn from(err: std::io::Error) -> Self {
        let code = match err.kind() {
            std::io::ErrorKind::NotFound => "CLI_NOT_FOUND",
            std::io::ErrorKind::PermissionDenied => "PERMISSION_DENIED",
            _ => "EXEC_FAILED",
        };
        ExecError {
            code: code.to_string(),
            message: err.to_string(),
        }
    }
}

/// Runs the Endstate CLI once, and waits until it ends.
///
/// Only a worker thread may call this, because the window stands still while its own thread waits.
///
/// # Arguments
/// * `exe` - Executable to run (e.g., "endstate" or "__bundled__")
/// * `args` - Command line arguments to pass to the executable
///
/// # Returns
/// * `Ok(ExecResult)` - Execution completed (check exit_code for success)
/// * `Err(ExecError)` - Execution failed to start (e.g., CLI not found)
fn run_engine_once(
    app: AppHandle,
    exe: String,
    args: Vec<String>,
    stdin_input: Option<String>,
) -> Result<ExecResult, ExecError> {
    let mut cmd = if exe == "__bundled__" {
        engine_adapter::build_bundled_command(&app, &args).map_err(|e| ExecError {
            code: e.code,
            message: e.message,
        })?
    } else {
        cmd_impl::build_engine_command(&exe, &args)
    };

    let output = cmd_impl::run_to_end(&mut cmd, stdin_input)?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    let exit_code = output.status.code().unwrap_or(-1);

    Ok(ExecResult {
        stdout,
        stderr,
        exit_code,
    })
}

/// Execute the Endstate CLI once with the given arguments, and give its output and exit code to the frontend.
///
/// The engine works on a worker thread, so the window stays free. Two calls can run at the same time.
#[tauri::command]
async fn endstate_exec(
    app: AppHandle,
    exe: String,
    args: Vec<String>,
    stdin_input: Option<String>,
) -> Result<ExecResult, ExecError> {
    tauri::async_runtime::spawn_blocking(move || run_engine_once(app, exe, args, stdin_input))
        .await
        .map_err(|e| ExecError {
            code: "EXEC_FAILED".to_string(),
            message: format!("Task join error: {}", e),
        })?
}

/// Check if an engine run is currently active.
///
/// # Returns
/// * `true` if a run is in progress, `false` otherwise
#[tauri::command]
fn engine_is_running(run_state: State<'_, SharedRunState>) -> bool {
    engine_adapter::is_run_active(&run_state)
}

/// Check if a file exists at the given path.
///
/// # Arguments
/// * `path` - Path to check
///
/// # Returns
/// * `Ok(true)` if file exists and is a file (not directory)
/// * `Ok(false)` if file does not exist or is a directory
#[tauri::command]
fn check_file_exists(path: String) -> Result<bool, String> {
    use std::path::Path;

    let file_path = Path::new(&path);
    Ok(file_path.exists() && file_path.is_file())
}

/// List the runs the app saved under `<profiles>/Runs`: the newest `limit` summaries and the number of
/// run folders. A missing Runs folder holds no runs; one that cannot be read is an error.
#[tauri::command]
fn list_saved_runs(
    runs_directory: String,
    summary_file: String,
    limit: usize,
) -> Result<endstate_engine_core::saved_runs::SavedRuns, String> {
    endstate_engine_core::saved_runs::list_saved_runs(&runs_directory, &summary_file, limit)
}

/// Get the default profiles directory path.
///
/// Creates the directory if it doesn't exist.
///
/// # Returns
/// * `Ok(String)` - Absolute path to the setups directory
/// * `Err(String)` - Failed to determine or create directory
#[tauri::command]
fn get_default_profiles_directory() -> Result<String, String> {
    endstate_engine_core::cmd::get_default_profiles_directory()
}

/// Get the capture cache directory path for transient capture output.
///
/// Returns %LOCALAPPDATA%\Endstate\cache\captures on Windows.
/// Creates the directory if it doesn't exist.
/// This directory is for temporary capture output that hasn't been saved as a profile yet.
///
/// # Returns
/// * `Ok(String)` - Absolute path to the capture cache directory
/// * `Err(String)` - Failed to determine or create directory
#[tauri::command]
fn get_capture_cache_directory() -> Result<String, String> {
    endstate_engine_core::cmd::get_capture_cache_directory()
}

/// Copy a file from source to destination.
///
/// # Arguments
/// * `source_path` - Path to the source file
/// * `dest_path` - Path to the destination file
///
/// # Returns
/// * `Ok(())` - File copied successfully
/// * `Err(String)` - Failed to copy file
#[tauri::command]
fn copy_file(source_path: String, dest_path: String) -> Result<(), String> {
    cmd_impl::copy_file(&source_path, &dest_path)
}

/// Delete a file silently (ignore if not found).
///
/// # Arguments
/// * `path` - Path to the file to delete
///
/// # Returns
/// * `Ok(())` - File deleted or didn't exist
/// * `Err(String)` - Failed to delete file (other than not found)
#[tauri::command]
fn delete_file_silent(path: String) -> Result<(), String> {
    use std::path::Path;

    let file_path = Path::new(&path);
    if !file_path.exists() {
        return Ok(()); // Already gone, success
    }
    if !file_path.is_file() {
        return Ok(()); // Not a file, ignore
    }

    fs::remove_file(file_path).map_err(|e| format!("Failed to delete file: {}", e))
}

/// Removes the transient capture files of earlier runs, at the start of the app.
///
/// # Returns
/// The files that hold a recovery key. Those stay, and the app names them.
#[tauri::command]
fn cleanup_capture_cache() -> Vec<String> {
    endstate_engine_core::cmd::cleanup_capture_cache()
}

/// Where each path leads once every link in it is followed.
#[tauri::command]
fn real_paths(paths: Vec<String>) -> Vec<String> {
    endstate_engine_core::cmd::real_paths(paths)
}

/// Ensure a directory exists by creating it if necessary.
///
/// # Arguments
/// * `path` - Directory path to ensure exists
///
/// # Returns
/// * `Ok(())` - Directory exists or was created
/// * `Err(String)` - Failed to create directory
#[tauri::command]
fn ensure_dir(path: String) -> Result<(), String> {
    cmd_impl::ensure_dir(&path)
}

/// Makes a typed storage folder when it is missing. Returns the one plain line that refuses the
/// folder, or `None` when it is ready. A refusal is a value, not an error, so the field shows
/// it as written and not wrapped in the transport's failure text.
#[tauri::command]
fn prepare_storage_folder(path: String) -> Option<String> {
    cmd_impl::prepare_storage_folder(&path)
}

/// Copy a save file into the setups folder under a name that no listing shows.
///
/// `async` here runs the copy on a worker thread: a large save must not hold the window.
#[tauri::command(async)]
fn stage_save_file(source_path: String, profiles_dir: String) -> Result<String, String> {
    endstate_engine_core::cmd::stage_save_file(&source_path, &profiles_dir)
}

/// The same for the bytes of a save file that arrives without a path.
#[tauri::command(async)]
fn stage_save_bytes(
    data: String,
    file_name: String,
    profiles_dir: String,
) -> Result<String, String> {
    endstate_engine_core::cmd::stage_save_bytes(&data, &file_name, &profiles_dir)
}

/// Give the copy the name of the file, without replacing a file that has it.
#[tauri::command]
fn keep_staged_save(
    staged_path: String,
    file_name: String,
    profiles_dir: String,
) -> Result<String, String> {
    endstate_engine_core::cmd::keep_staged_save(&staged_path, &file_name, &profiles_dir)
}

/// Remove the copy of a save file that the engine did not take.
#[tauri::command]
fn discard_staged_save(staged_path: String, profiles_dir: String) -> Result<(), String> {
    endstate_engine_core::cmd::discard_staged_save(&staged_path, &profiles_dir)
}

/// Remove the copies that stopped imports left behind more than a day ago.
#[tauri::command]
fn remove_old_staged_saves(profiles_dir: String) -> Result<(), String> {
    endstate_engine_core::cmd::remove_old_staged_saves(&profiles_dir)
}

/// Validate, stage, and commit a bare manifest through the shared core importer.
#[tauri::command]
fn import_profile(source_path: String, profiles_dir: String) -> Result<String, String> {
    endstate_engine_core::cmd::import_profile(&source_path, &profiles_dir)
}

/// Validate, stage, and commit a browser/drop manifest through shared core.
#[tauri::command]
fn import_profile_text(
    content: String,
    file_name: String,
    profiles_dir: String,
) -> Result<String, String> {
    endstate_engine_core::cmd::import_profile_text(&content, &file_name, &profiles_dir)
}

/// List manifest files in a directory.
///
/// Searches for *.json, *.jsonc, *.json5 files in the specified directory.
///
/// # Arguments
/// * `directory` - Path to the directory to search
///
/// # Returns
/// * `Ok(Vec<String>)` - List of absolute file paths
/// * `Err(String)` - Failed to read directory
#[tauri::command]
fn list_manifest_files(
    directory: String,
    include_availability: Option<bool>,
) -> Result<serde_json::Value, String> {
    endstate_engine_core::storage::list_manifest_files_value(
        &directory,
        include_availability == Some(true),
    )
}

#[tauri::command]
fn discover_sync_folders() -> Vec<endstate_engine_core::storage::ProviderDiscovery> {
    endstate_engine_core::storage::discover_sync_folders()
}

#[tauri::command]
fn save_profile(
    path: String,
    content: String,
    metadata: Option<String>,
    create_new: bool,
) -> Result<(), String> {
    endstate_engine_core::storage::save_profile(&path, &content, metadata.as_deref(), create_new)
}

/// Delete a profile and what it owns inside the setups folder: its manifest and sidecar,
/// or an imported bundle's whole folder. Nothing outside the setups folder is touched.
#[tauri::command]
fn delete_profile(path: String, profiles_dir: String) -> Result<(), String> {
    endstate_engine_core::storage::delete_profile(&path, &profiles_dir)
}

#[tauri::command]
fn setup_destination_choices(
    app: AppHandle,
    profile_key: String,
    apps: Option<std::collections::BTreeMap<String, serde_json::Value>>,
    opened_folder: Option<String>,
) -> Result<endstate_engine_core::destination_choices::SavedChoices, String> {
    let app_data = local_data(&app)?;
    let app_data = match opened_folder {
        Some(folder) => endstate_engine_core::opened_saves::own_folder(&app_data, &folder)?,
        None => app_data,
    };
    endstate_engine_core::destination_choices::destination_choices(&app_data, &profile_key, apps)
}

/// The paths that are saves with a password, by their content.
#[tauri::command(async)]
fn locked_saves(paths: Vec<String>) -> Vec<String> {
    endstate_engine_core::opened_saves::locked_saves(paths)
}

/// Refuses a place for a file that the engine writes, when Endstate empties it.
#[tauri::command(async)]
fn refuse_own_cache(path: String) -> Result<(), String> {
    endstate_engine_core::cmd::refuse_own_cache(&path)
}

/// Puts a finished locked save in the place of an older file beside it.
#[tauri::command(async)]
fn replace_with_locked(new_path: String, old_path: String) -> Result<(), String> {
    endstate_engine_core::opened_saves::replace_with_locked(&new_path, &old_path)
}

/// The folders of opened saves lie in the app's local data: nothing copies that to another computer.
fn local_data(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_local_data_dir().map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn make_opened_save_folder(app: AppHandle) -> Result<std::path::PathBuf, String> {
    endstate_engine_core::opened_saves::make(&local_data(&app)?)
}

#[tauri::command(async)]
fn free_settings_folder(app: AppHandle, name: String) -> Result<std::path::PathBuf, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    endstate_engine_core::settings_folder::free(&home, &name)
}

#[tauri::command(async)]
fn keep_opened_save_folder(app: AppHandle, folder: String) -> Result<(), String> {
    endstate_engine_core::opened_saves::keep(&local_data(&app)?, &folder)
}

#[tauri::command(async)]
fn remove_opened_save_folder(
    app: AppHandle,
    folder: String,
    after_setup: bool,
) -> Result<bool, String> {
    endstate_engine_core::opened_saves::remove(&local_data(&app)?, &folder, after_setup)
}

#[tauri::command(async)]
fn clean_opened_saves(app: AppHandle) -> Result<endstate_engine_core::opened_saves::Left, String> {
    endstate_engine_core::opened_saves::clean(&local_data(&app)?)
}

/// Read a text file from disk.
///
/// # Arguments
/// * `path` - Path to the file to read
///
/// # Returns
/// * `Ok(String)` - File contents
/// * `Err(String)` - Failed to read file
#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    endstate_engine_core::cmd::read_text_file(&path)
}

/// Write base64-encoded bytes to a file (binary).
///
/// Used by the recovery-key dialog to write a generated PDF without bundling
/// `@tauri-apps/plugin-fs`. Decodes base64 in Rust and writes the raw bytes.
#[tauri::command]
fn write_file_base64(path: String, data_base64: String) -> Result<(), String> {
    endstate_engine_core::cmd::write_file_base64(&path, &data_base64)
}

/// Read a binary file and return its contents as base64.
#[tauri::command]
fn read_file_base64(path: String) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    let file_path = std::path::Path::new(&path);
    if !file_path.exists() || !file_path.is_file() {
        return Err("File does not exist".to_string());
    }
    let bytes = fs::read(file_path).map_err(|e| format!("Failed to read file: {}", e))?;
    Ok(STANDARD.encode(&bytes))
}

/// Write a text file to disk.
///
/// # Arguments
/// * `path` - Path to the file to write
/// * `content` - Content to write
/// * `is_copy` - A person chose the place, so it cannot be the folder that each start empties
///
/// # Returns
/// * `Ok(())` - File written successfully
/// * `Err(String)` - Failed to write file
// To wait for the disk must not hold the window.
#[tauri::command(async)]
fn write_text_file(
    path: String,
    content: String,
    in_one_step: Option<bool>,
    is_copy: Option<bool>,
) -> Result<(), String> {
    if is_copy == Some(true) {
        endstate_engine_core::cmd::refuse_own_cache(&path)?;
    }
    if in_one_step == Some(true) {
        return endstate_engine_core::cmd::replace_text_file(&path, &content);
    }
    fs::write(&path, content).map_err(|e| format!("Failed to write file: {}", e))
}

/// Validate a profile manifest against the Endstate profile contract.
///
/// This is a pure file-based validation - reads the file, parses JSON/JSONC,
/// and validates the structure. NO process spawning.
///
/// # Arguments
/// * `path` - Path to the profile file to validate
///
/// # Returns
/// * `Ok(ValidationResult)` - Validation completed (check valid field)
/// * `Err(String)` - Failed to read/parse file
#[tauri::command]
fn validate_profile(path: String) -> Result<endstate_engine_core::cmd::ValidationResult, String> {
    endstate_engine_core::cmd::validate_profile(&path)
}

/// Write text to a debug file (DEV-only).
/// Used by TS layer to persist JSON candidates for debugging.
///
/// # Arguments
/// * `filename` - Filename (will be placed in debug directory)
/// * `content` - Text content to write
///
/// # Returns
/// * `Ok(String)` - Full path to written file
/// * `Err(String)` - Failed to write file
#[tauri::command]
fn write_text_file_debug(filename: String, content: String) -> Result<String, String> {
    #[cfg(debug_assertions)]
    {
        let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
        let debug_dir = std::path::PathBuf::from(&local_app_data)
            .join("Endstate")
            .join("debug");
        std::fs::create_dir_all(&debug_dir)
            .map_err(|e| format!("Failed to create debug dir: {}", e))?;

        let path = debug_dir.join(&filename);
        std::fs::write(&path, &content)
            .map_err(|e| format!("Failed to write debug file: {}", e))?;

        Ok(path.display().to_string())
    }

    #[cfg(not(debug_assertions))]
    {
        // In release builds, do nothing
        let _ = (filename, content);
        Ok("debug writing disabled in release".to_string())
    }
}

/// Open a folder in the OS file explorer.
///
/// # Arguments
/// * `path` - Path to the folder to open
///
/// # Returns
/// * `Ok(())` - Folder opened successfully
/// * `Err(String)` - Failed to open folder
#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    cmd_impl::open_folder(&path)
}

/// Open a web link (`http` or `https`) or an existing folder in the system's
/// default handler, started without the app's own environment. Refuses anything else.
#[tauri::command]
fn open_external(target: String) -> Result<(), String> {
    cmd_impl::open_external(&target)
}

/// Whether the running AppImage can be updated where it lies. False on every other system and for a
/// build that is not a running AppImage: the updater would rewrite the running binary instead.
#[tauri::command]
fn can_replace_appimage(app: tauri::AppHandle) -> bool {
    #[cfg(target_os = "linux")]
    {
        app.env()
            .appimage
            .filter(|_| endstate_engine_core::child_env::runs_from_appimage())
            .is_some_and(|appimage| {
                endstate_engine_core::update_target::can_replace_in_place(appimage.as_ref())
            })
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        false
    }
}

/// Run endstate with streaming output.
///
/// Spawns the process and emits events to the specified channel:
/// - {"type": "stdout", "data": "..."}
/// - {"type": "stderr", "data": "..."}
/// - {"type": "exit", "exitCode": 0}
///
/// # Arguments
/// * `app` - Tauri app handle for emitting events
/// * `exe` - Executable path
/// * `args` - Command line arguments
/// * `event_channel` - Event channel name to emit to
///
/// # Returns
/// * `Ok(())` - Process completed
/// * `Err(String)` - Failed to start process
#[tauri::command]
async fn run_endstate_streaming(
    app: AppHandle,
    exe: String,
    args: Vec<String>,
    event_channel: String,
) -> Result<(), String> {
    use serde_json::json;
    #[cfg(debug_assertions)]
    use std::io::Write;
    use std::io::{BufRead, BufReader};
    use std::process::Stdio;

    let result = tauri::async_runtime::spawn_blocking(move || {
        // Generate run_id for debug artifacts
        let _run_id = format!(
            "{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0)
        );

        // DEV-ONLY: Setup debug artifact files
        #[cfg(debug_assertions)]
        let debug_dir = {
            let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
            let dir = std::path::PathBuf::from(&local_app_data)
                .join("Endstate")
                .join("debug")
                .join(&_run_id);
            std::fs::create_dir_all(&dir).ok();
            dir
        };

        #[cfg(debug_assertions)]
        let stdout_log_path = debug_dir.join("stdout.log");
        #[cfg(debug_assertions)]
        let stderr_log_path = debug_dir.join("stderr.log");
        #[cfg(debug_assertions)]
        let meta_path = debug_dir.join("meta.json");

        let _cwd = std::env::current_dir()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|_| "unknown".to_string());
        let _mode = if exe == "endstate" || exe == "__bundled__" {
            "bundled/path"
        } else {
            "unknown"
        };

        // Resolve absolute path of executable for bundled/path mode
        let _resolved_exe = if exe == "endstate" {
            which::which("endstate")
                .map(|p| p.display().to_string())
                .unwrap_or_else(|_| format!("{} (NOT FOUND IN PATH)", exe))
        } else {
            exe.clone()
        };

        // DEV-ONLY: Log engine invocation details for debugging
        #[cfg(debug_assertions)]
        {
            eprintln!("=== ENGINE INVOCATION (DEV) ===");
            eprintln!("  run_id: {}", &_run_id);
            eprintln!("  exe (raw): {}", &exe);
            eprintln!("  exe (resolved): {}", &_resolved_exe);
            eprintln!("  args: {:?}", &args);
            eprintln!("  cwd: {}", &_cwd);
            eprintln!("  mode: {}", _mode);
            eprintln!("  debug_dir: {}", debug_dir.display());
            eprintln!("================================");
        }

        let start_time = std::time::Instant::now();

        let mut cmd = if exe == "__bundled__" {
            match crate::engine_adapter::build_bundled_command(&app, &args) {
                Ok(c) => c,
                Err(e) => {
                    return Err(format!("Bundled engine error: {}", e.message));
                }
            }
        } else {
            crate::cmd_impl::build_engine_command(&exe, &args)
        };
        // No input: from a terminal's, the engine would ask for a password there, out of the person's sight.
        cmd.stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let endstate_engine_core::ending::Run { mut child, entry } =
            endstate_engine_core::ending::RUNS
                .spawn(&mut cmd)
                .map_err(|e| format!("Failed to spawn process: {}", e))?;

        let stdout = child.stdout.take().ok_or("Failed to capture stdout")?;
        let stderr = child.stderr.take().ok_or("Failed to capture stderr")?;

        // DEV-ONLY: Create debug log files
        #[cfg(debug_assertions)]
        let stdout_log_file = std::sync::Arc::new(std::sync::Mutex::new(
            std::fs::File::create(&stdout_log_path).ok(),
        ));
        #[cfg(debug_assertions)]
        let stderr_log_file = std::sync::Arc::new(std::sync::Mutex::new(
            std::fs::File::create(&stderr_log_path).ok(),
        ));

        #[cfg(debug_assertions)]
        let stdout_bytes = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        #[cfg(debug_assertions)]
        let stderr_bytes = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        #[cfg(debug_assertions)]
        let stdout_lines = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        #[cfg(debug_assertions)]
        let stderr_lines = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));

        let app_clone = app.clone();
        let channel_clone = event_channel.clone();
        #[cfg(debug_assertions)]
        let stdout_log_clone = stdout_log_file.clone();
        #[cfg(debug_assertions)]
        let stdout_bytes_clone = stdout_bytes.clone();
        #[cfg(debug_assertions)]
        let stdout_lines_clone = stdout_lines.clone();

        let stdout_thread = std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines() {
                if let Ok(line) = line {
                    // DEV-ONLY: Write to debug log with length prefix
                    #[cfg(debug_assertions)]
                    {
                        if let Ok(mut guard) = stdout_log_clone.lock() {
                            if let Some(ref mut file) = *guard {
                                let _ = writeln!(
                                    file,
                                    "LEN={} | {}",
                                    line.len(),
                                    log_text::without_icons(&line)
                                );
                            }
                        }
                        stdout_bytes_clone
                            .fetch_add(line.len(), std::sync::atomic::Ordering::Relaxed);
                        stdout_lines_clone.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                    }

                    let _ = app_clone.emit(
                        &channel_clone,
                        json!({
                            "type": "stdout",
                            "data": line + "\n"
                        }),
                    );
                }
            }
        });

        let app_clone = app.clone();
        let channel_clone = event_channel.clone();
        #[cfg(debug_assertions)]
        let stderr_log_clone = stderr_log_file.clone();
        #[cfg(debug_assertions)]
        let stderr_bytes_clone = stderr_bytes.clone();
        #[cfg(debug_assertions)]
        let stderr_lines_clone = stderr_lines.clone();

        let stderr_thread = std::thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines() {
                if let Ok(line) = line {
                    // DEV-ONLY: Write to debug log with length prefix
                    #[cfg(debug_assertions)]
                    {
                        if let Ok(mut guard) = stderr_log_clone.lock() {
                            if let Some(ref mut file) = *guard {
                                let _ = writeln!(file, "LEN={} | {}", line.len(), &line);
                            }
                        }
                        stderr_bytes_clone
                            .fetch_add(line.len(), std::sync::atomic::Ordering::Relaxed);
                        stderr_lines_clone.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                    }

                    let _ = app_clone.emit(
                        &channel_clone,
                        json!({
                            "type": "stderr",
                            "data": line + "\n"
                        }),
                    );
                }
            }
        });

        let status = child
            .wait()
            .map_err(|e| format!("Failed to wait for process: {}", e))?;
        drop(entry);
        let exit_code = status.code().unwrap_or(-1);

        stdout_thread.join().ok();
        stderr_thread.join().ok();

        let _elapsed = start_time.elapsed();

        // DEV-ONLY: Write meta.json with run details
        #[cfg(debug_assertions)]
        {
            let meta = json!({
                "run_id": _run_id,
                "exe_raw": exe,
                "exe_resolved": _resolved_exe,
                "args": args,
                "cwd": _cwd,
                "mode": _mode,
                "exit_code": exit_code,
                "elapsed_ms": _elapsed.as_millis() as u64,
                "stdout_bytes": stdout_bytes.load(std::sync::atomic::Ordering::Relaxed),
                "stdout_lines": stdout_lines.load(std::sync::atomic::Ordering::Relaxed),
                "stderr_bytes": stderr_bytes.load(std::sync::atomic::Ordering::Relaxed),
                "stderr_lines": stderr_lines.load(std::sync::atomic::Ordering::Relaxed),
                "stdout_log": stdout_log_path.display().to_string(),
                "stderr_log": stderr_log_path.display().to_string(),
            });
            if let Ok(meta_str) = serde_json::to_string_pretty(&meta) {
                let _ = std::fs::write(&meta_path, meta_str);
            }

            eprintln!("=== ENGINE COMPLETE (DEV) ===");
            eprintln!("  run_id: {}", &_run_id);
            eprintln!("  exit_code: {}", exit_code);
            eprintln!(
                "  stdout_lines: {}",
                stdout_lines.load(std::sync::atomic::Ordering::Relaxed)
            );
            eprintln!(
                "  stderr_lines: {}",
                stderr_lines.load(std::sync::atomic::Ordering::Relaxed)
            );
            eprintln!("  debug files:");
            eprintln!("    stdout: {}", stdout_log_path.display());
            eprintln!("    stderr: {}", stderr_log_path.display());
            eprintln!("    meta: {}", meta_path.display());
            eprintln!("=============================");
        }

        let _ = app.emit(
            &event_channel,
            json!({
                "type": "exit",
                "exitCode": exit_code
            }),
        );

        Ok::<(), String>(())
    })
    .await
    .map_err(|e| format!("Task join error: {}", e))??;

    Ok(result)
}

/// Event carrying the file arguments of a *warm* launch to the frontend.
///
/// Emitted from the single-instance callback when the user opens a bundle while
/// Endstate is already running. Cold starts cannot use an event — the webview
/// does not exist yet — so they go through [`PendingOpenArgs`] instead.
const OPENED_FILES_EVENT: &str = "endstate://opened-files";

/// Command-line arguments captured at process start, waiting for the frontend.
///
/// When Windows opens a `.endstate` bundle via the file association it launches
/// us with the path as `argv[1]` (see `windows/installer.nsi`, which registers
/// `endstate.exe "%1"`). At that moment there is nothing listening, so the
/// arguments are parked here and the frontend drains them once on mount via
/// [`take_opened_file_args`].
///
/// Which arguments actually name an importable profile is decided by the shared predicate in
/// `src/lib/profile-extensions.ts`, so that rule is never duplicated here.
///
/// It is `None` once the frontend has drained it: from then on there is a listener.
struct PendingOpenArgs(std::sync::Mutex<Option<Vec<String>>>);

/// macOS starts an app without arguments and hands over the opened files afterwards, in a message that can come
/// before the page is there or at any later time.
#[cfg(target_os = "macos")]
fn hand_over_opened_files(app: &tauri::AppHandle, urls: Vec<tauri::Url>) {
    let opened: Vec<String> = urls
        .into_iter()
        // A link has its own way in, the plugin for links.
        .filter(|url| url.scheme() == "file")
        .filter_map(|url| url.to_file_path().ok())
        .filter_map(|path| path.into_os_string().into_string().ok())
        .collect();
    if opened.is_empty() {
        return;
    }
    if let Ok(mut pending) = app.state::<PendingOpenArgs>().0.lock() {
        if let Some(parked) = pending.as_mut() {
            parked.extend(opened);
            return;
        }
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    let _ = app.emit(OPENED_FILES_EVENT, opened);
}

/// Drain the launch arguments captured before the webview existed.
///
/// Returns them at most once: a reload of the webview must not re-import a
/// bundle the user already opened.
#[tauri::command]
fn take_opened_file_args(pending: State<'_, PendingOpenArgs>) -> Vec<String> {
    match pending.0.lock() {
        Ok(mut args) => args.take().unwrap_or_default(),
        // A poisoned mutex only means a previous holder panicked; there is
        // nothing to import in that case and failing the launch would be worse.
        Err(_) => Vec::new(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(
            |app, arguments, _working_directory| {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }

                // Warm start: the running instance already has a listener, so
                // hand the arguments straight to it. Emitting unconditionally
                // is safe — the frontend ignores argv that names no profile.
                let opened = endstate_engine_core::launch_args::launch_file_args(arguments);
                if !opened.is_empty() {
                    let _ = app.emit(OPENED_FILES_EVENT, opened);
                }
            },
        ));
    }

    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(create_run_state())
        .manage(EventBroadcaster::new())
        // Cold start: park argv now, before the window exists, so a bundle
        // double-clicked from Explorer survives until the frontend can drain it.
        .manage(PendingOpenArgs(std::sync::Mutex::new(Some(
            endstate_engine_core::launch_args::launch_file_args(std::env::args()),
        ))))
        .setup(|app| {
            at_end::remove_opened_saves(app.handle());

            #[cfg(all(not(debug_assertions), windows))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;

                // Repair missing installer protocol registration in
                // packaged builds without allowing dev builds to replace the
                // installed handler with a temporary debug executable.
                // Register the known scheme explicitly. This keeps runtime repair
                // independent of whether the generated plugin config is present.
                let _ = app.deep_link().register("endstate");
            }

            // The desktop entry of a deb or rpm opens the links. An AppImage has no installed entry, and it can
            // move, so it makes one of its own at each start. An earlier version made one for every build, and it
            // comes before the entry of the package, so an installed app keeps that one right. The plugin takes the
            // address from APPIMAGE, which can name the AppImage of another program that started this one.
            #[cfg(all(not(debug_assertions), target_os = "linux"))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;

                let named = app.env().appimage.is_some();
                let mounted = endstate_engine_core::child_env::runs_from_appimage();
                let has_own_entry = || {
                    let name = std::env::current_exe()
                        .ok()?
                        .file_name()?
                        .to_str()?
                        .to_owned();
                    let entries = app.path().data_dir().ok()?.join("applications");
                    Some(entries.join(format!("{name}-handler.desktop")).is_file())
                };
                if named == mounted && (mounted || has_own_entry() == Some(true)) {
                    let _ = app.deep_link().register("endstate");
                }
            }

            // The host window is created programmatically (tauri.conf.json's
            // `app.windows` is empty). This restores the simple always-create
            // bootstrap after the headless dev-bridge experiment (#81) was
            // retired: the dev bridge now runs as the standalone
            // `endstate-dev-bridge` binary, so the Tauri process no longer needs
            // a windowless mode. Livewire drives the standalone bridge directly.
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("Endstate")
                // The size of the design. On a smaller screen the window gets as much as there is.
                .inner_size(1152.0, 752.0)
                .min_inner_size(800.0, 600.0)
                .prevent_overflow()
                .resizable(true)
                .fullscreen(false)
                // `--background` of the page, so that the window is never white before the page is there.
                .background_color(tauri::window::Color(16, 15, 15, 255))
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            endstate_exec,
            engine_is_running,
            list_manifest_files,
            discover_sync_folders,
            save_profile,
            setup_destination_choices,
            locked_saves,
            refuse_own_cache,
            replace_with_locked,
            make_opened_save_folder,
            free_settings_folder,
            keep_opened_save_folder,
            remove_opened_save_folder,
            clean_opened_saves,
            run_endstate_streaming,
            check_file_exists,
            list_saved_runs,
            get_default_profiles_directory,
            get_capture_cache_directory,
            ensure_dir,
            prepare_storage_folder,
            import_profile,
            import_profile_text,
            stage_save_file,
            stage_save_bytes,
            keep_staged_save,
            discard_staged_save,
            remove_old_staged_saves,
            open_folder,
            open_external,
            read_text_file,
            read_file_base64,
            write_file_base64,
            write_text_file,
            write_text_file_debug,
            delete_profile,
            delete_file_silent,
            copy_file,
            cleanup_capture_cache,
            real_paths,
            validate_profile,
            take_opened_file_args,
            can_replace_appimage
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            // A run of the engine can need some seconds to end, and nothing answers in the window then.
            if let tauri::RunEvent::ExitRequested { .. } = event {
                for window in app.webview_windows().values() {
                    let _ = window.hide();
                }
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                hand_over_opened_files(app, urls);
            }
        });
}
