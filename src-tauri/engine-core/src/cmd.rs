//! Shared engine command + file-op implementations.
//!
//! Pure business-logic functions with no Tauri dependencies. The app crate's
//! command wrappers and the standalone dev bridge both delegate here.
//! `build_engine_command` carries the Windows `cmd /C` PATH-shim landmine —
//! all engine spawn sites must use it.

use std::ffi::OsStr;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

use crate::ending::{Run, RUNS};
use serde::{Deserialize, Serialize};

/// Result of CLI execution.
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

/// Profile validation result.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationResult {
    pub valid: bool,
    pub errors: Vec<ValidationError>,
    pub summary: Option<ProfileSummary>,
}

/// Validation error with code and message.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationError {
    pub code: String,
    pub message: String,
}

/// Profile summary for valid profiles.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSummary {
    pub name: String,
    pub version: i32,
    pub app_count: i32,
    pub captured: Option<String>,
}

/// Build a Command for the engine binary.
///
/// With the Go engine, this is simple — just spawn the exe with args.
/// Passes through ENDSTATE_ROOT if set in the environment so the binary
/// can find modules/ and payload/.
///
/// All engine process spawn sites MUST use this helper instead of Command::new(exe)
/// directly. See CLAUDE.md (Rust Backend).
pub fn build_engine_command(exe: impl AsRef<OsStr>, args: &[String]) -> Command {
    let mut cmd = crate::child_env::host_command(exe);
    cmd.args(args);

    // Pass through ENDSTATE_ROOT so the Go binary can find modules/, payload/, etc.
    if let Ok(root) = std::env::var("ENDSTATE_ROOT") {
        cmd.env("ENDSTATE_ROOT", &root);
    }

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    cmd
}

pub fn endstate_exec(exe: String, args: Vec<String>) -> Result<ExecResult, ExecError> {
    let output = build_engine_command(&exe, &args).output()?;
    Ok(ExecResult {
        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
        exit_code: output.status.code().unwrap_or(-1),
    })
}

pub fn check_file_exists(path: &str) -> Result<bool, String> {
    let p = Path::new(path);
    Ok(p.exists() && p.is_file())
}

pub fn get_default_profiles_directory() -> Result<String, String> {
    // Use the same user folders as the CLI on Linux and macOS.
    let profiles_dir = match std::env::consts::OS {
        "linux" => dirs::data_dir().map(|directory| directory.join("endstate").join("profiles")),
        "macos" => dirs::data_dir().map(|directory| directory.join("Endstate").join("Profiles")),
        // One component per join: a slash inside a name stays a slash on Windows and splits the path's spelling.
        _ => dirs::document_dir().map(|directory| directory.join("Endstate").join("Setups")),
    }
    .ok_or_else(|| "Failed to determine the user profiles directory".to_string())?;
    fs::create_dir_all(&profiles_dir)
        .map_err(|e| format!("Failed to create setups directory: {}", e))?;
    profiles_dir
        .to_str()
        .ok_or_else(|| "Invalid path encoding".to_string())
        .map(|s| s.to_string())
}

/// The one place that names the capture cache folder. Recovery-file cleanup
/// only works while the folder that writes and the folder that cleans agree.
pub(crate) fn capture_cache_dir() -> Option<std::path::PathBuf> {
    match std::env::consts::OS {
        // Linux and macOS keep disposable files in the user cache folder, named
        // in lowercase like the CLI's own folders. Windows keeps LocalAppData.
        "linux" | "macos" => dirs::cache_dir().map(|d| d.join("endstate").join("captures")),
        _ => dirs::data_local_dir().map(|d| d.join("Endstate").join("cache").join("captures")),
    }
}

pub fn get_capture_cache_directory() -> Result<String, String> {
    let cache_dir = capture_cache_dir()
        .ok_or_else(|| "Failed to determine the capture cache directory".to_string())?;
    fs::create_dir_all(&cache_dir)
        .map_err(|e| format!("Failed to create capture cache directory: {}", e))?;
    cache_dir
        .to_str()
        .ok_or_else(|| "Invalid path encoding".to_string())
        .map(|s| s.to_string())
}

/// Runs a command to its end, with `input` on its standard input.
pub fn run_to_end(cmd: &mut Command, input: Option<String>) -> std::io::Result<Output> {
    cmd.stdin(if input.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    })
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());
    let Run {
        mut child,
        entry,
    } = RUNS.spawn(cmd)?;
    // Dropping it closes the input, so the program sees its end.
    if let (Some(input), Some(mut stdin)) = (input, child.stdin.take()) {
        match stdin.write_all(input.as_bytes()) {
            // The program ended without reading it, and its answer says why.
            Err(e) if e.kind() == std::io::ErrorKind::BrokenPipe => {}
            written => written?,
        }
    }
    let output = child.wait_with_output()?;
    if output.status.success() {
        entry.ended_well();
    }
    Ok(output)
}

/// Each start empties the folder of captures (`clean_cache`), so a copy that a person puts there is lost. The files
/// that Endstate itself writes there are not copies, and do not come here. The folder of an opened save goes too. A lock
/// and a download ask this before the engine starts, because the engine knows neither folder. save-failure.ts knows the
/// text.
pub fn refuse_own_cache(path: &str) -> Result<(), String> {
    let path = Path::new(path);
    if capture_cache_dir().is_some_and(|cache| is_directly_in(path, &cache))
        || crate::opened_saves::is_inside_one(path)
    {
        return Err(
            "Endstate empties this folder when it starts. Choose another folder for your copy"
                .to_string(),
        );
    }
    Ok(())
}

/// A folder inside `folder` does not count: the cleanup leaves it alone. Two ways to one folder do.
fn is_directly_in(path: &Path, folder: &Path) -> bool {
    let real = |one: &Path| fs::canonicalize(one).unwrap_or_else(|_| one.to_path_buf());
    path.parent()
        .is_some_and(|parent| real(parent) == real(folder))
}

pub fn copy_file(source_path: &str, dest_path: &str) -> Result<(), String> {
    let source = Path::new(source_path);
    let dest = Path::new(dest_path);
    if !source.exists() || !source.is_file() {
        return Err(format!("Source file does not exist: {}", source_path));
    }
    refuse_own_cache(dest_path)?;
    if let Some(parent) = dest.parent() {
        require_full_folder_path(parent)?;
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create destination directory: {}", e))?;
    }
    crate::storage::copy_profile(source_path, dest_path)
}

pub fn delete_file_silent(path: &str) -> Result<(), String> {
    let p = Path::new(path);
    if !p.exists() || !p.is_file() {
        return Ok(());
    }
    fs::remove_file(p).map_err(|e| format!("Failed to delete file: {}", e))
}

/// Removes what earlier runs left, and answers with the files in which a recovery key can be. A damaged file of a
/// sign-up stays too, but the answer leaves it out: nobody can read a key in it, so nothing may say that one is there.
pub fn cleanup_capture_cache() -> Vec<String> {
    capture_cache_dir().map_or_else(Vec::new, |folder| clean_cache(&folder))
}

fn clean_cache(folder: &Path) -> Vec<String> {
    let mut kept = Vec::new();
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let path = entry.path();
        if !path.is_file() {
            // The end of the app puts one in the place of a capture that was under way. Only an empty one goes.
            if entry.file_name().to_string_lossy().starts_with("capture_") {
                let _ = fs::remove_dir(&path);
            }
            continue;
        }
        if is_of_sign_up(&path) {
            if !is_damaged(&path) {
                kept.push(path.to_string_lossy().into_owned());
            }
        } else {
            let _ = fs::remove_file(&path);
        }
    }
    kept.sort();
    kept
}

/// Where each path leads once every link in it is followed. A path that leads nowhere stays as it is.
pub fn real_paths(paths: Vec<String>) -> Vec<String> {
    paths
        .into_iter()
        .map(|path| match fs::canonicalize(&path) {
            Ok(real) => real.to_string_lossy().into_owned(),
            Err(_) => path,
        })
        .collect()
}

/// A sign-up that ended before the person saved the key leaves its file here (sign-up-form.tsx), and it
/// can be the only key of the account. The dialog that shows the key removes the file.
fn is_of_sign_up(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.starts_with("recovery-") && name.ends_with(".txt"))
}

/// A key has 24 English words in small letters, of 3 to 8 letters each.
fn is_key(words: &[&str]) -> bool {
    words.len() == 24
        && words.iter().all(|word| {
            (3..=8).contains(&word.len()) && word.bytes().all(|byte| byte.is_ascii_lowercase())
        })
}

/// The same rule as `keyWordsOf` in key-file.ts. Lines with # are remarks. The key is all of the rest, or the one
/// line that is a key when somebody wrote a line of their own beside it. Two such lines are none. An editor can put
/// a byte-order mark before the text, and that is no part of it.
fn has_key(text: &str) -> bool {
    let lines: Vec<Vec<&str>> = text
        .trim_start_matches('\u{feff}')
        .lines()
        .filter(|line| !line.trim_start().starts_with('#'))
        .map(|line| line.split_whitespace().collect())
        .collect();
    is_key(&lines.concat()) || lines.iter().filter(|line| is_key(line)).count() == 1
}

/// The file can be read and holds no key. A file that cannot be read now can still hold one.
fn is_damaged(path: &Path) -> bool {
    match fs::read_to_string(path) {
        Ok(text) => !has_key(&text),
        Err(error) => error.kind() == std::io::ErrorKind::InvalidData,
    }
}

/// A folder that a person chose for their setups must be a full path on this
/// computer. Anything else, such as `Documents`, `~/Setups`, a `file://` address
/// or a path of another OS, would resolve against the app's working directory
/// and create a folder named after it there. `~` is refused, not expanded: the
/// stored text is the folder, and nothing else in the app expands it.
/// Windows keeps its valid forms: `C:\x`, `C:/x` and `\\server\share\x`.
///
/// The folder is also refused when it is an app bundle (see `is_app_bundle`) or holds a
/// control character: `is_openable_folder` refuses both, so a folder that the field keeps
/// is always one that "Open folder" can open. This is the one rule, and the field gets it
/// through `ensure_dir`.
pub fn require_full_folder_path(path: &Path) -> Result<(), String> {
    if has_control_character(path) {
        return Err(
            "That path has a character that a folder name can't hold. Retype it or choose a folder."
                .to_string(),
        );
    }
    if is_app_bundle(path) {
        return Err("That folder is an app bundle. Choose a different folder.".to_string());
    }
    if path.is_absolute() {
        return Ok(());
    }
    Err(if cfg!(windows) {
        "That isn't a full folder path. Enter one that starts with a drive letter, like C:\\Users\\you\\Setups."
    } else if cfg!(target_os = "macos") {
        "That isn't a full folder path. Enter one that starts with /, like /Users/you/Setups."
    } else {
        "That isn't a full folder path. Enter one that starts with /, like /home/you/Setups."
    }
    .to_string())
}

/// A control character (NUL included) cannot be typed into a folder name and breaks the
/// handler that opens the folder.
fn has_control_character(path: &Path) -> bool {
    path.to_string_lossy().chars().any(char::is_control)
}

/// A macOS `.app` bundle is a folder that `open` launches, so it is refused on every OS, one rule.
fn is_app_bundle(path: &Path) -> bool {
    path.extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("app"))
}

/// The one plain line for a folder that cannot be read or created, so no screen shows the
/// OS error text. The folder's own state decides the line; `error` only tells a refused
/// access from the rest, because that kind is the same on every OS.
pub(crate) fn plain_folder_problem(path: &Path, error: &std::io::Error, action: &str) -> String {
    // The first part of the path that exists is the one that is not a folder, whether it is
    // the path itself or a folder above it.
    if path
        .ancestors()
        .find(|part| part.exists())
        .is_some_and(|part| !part.is_dir())
    {
        return "That path is a file, not a folder. Enter a folder instead.".to_string();
    }
    match error.kind() {
        // Only reading a folder can say it is missing; a folder that could not be made
        // (for example under `/proc`) has to say it could not be made there.
        std::io::ErrorKind::NotFound if action == "open" => {
            "That folder doesn't exist. Choose one that does.".to_string()
        }
        std::io::ErrorKind::NotFound => {
            format!("Endstate can't {action} that folder there. Choose a different place.")
        }
        std::io::ErrorKind::PermissionDenied => {
            format!("Endstate isn't allowed to {action} that folder. Choose one you can use.")
        }
        _ => format!("Endstate can't {action} that folder. Choose a different one."),
    }
}

/// Makes the folder when it is missing, with every check of `require_full_folder_path`. A
/// path that is a file, or sits under one, is refused: the folder it names cannot exist.
/// A folder that exists but cannot be written, such as `/`, is refused too.
pub fn ensure_dir(path: &str) -> Result<(), String> {
    if path.is_empty() {
        return Err("Directory path cannot be empty".to_string());
    }
    let folder = Path::new(path);
    require_full_folder_path(folder)?;
    fs::create_dir_all(folder).map_err(|e| plain_folder_problem(folder, &e, "create"))?;
    require_writable_folder(folder)
}

/// The check is a real write, a probe file made and removed again: a permission bit, a
/// read-only mount or an ACL each decide the answer, and a list of paths would not.
fn require_writable_folder(folder: &Path) -> Result<(), String> {
    let probe = folder.join(unique_name(WRITE_CHECK_PREFIX));
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
        .map_err(|e| plain_folder_problem(folder, &e, "write to"))?;
    let _ = fs::remove_file(&probe);
    Ok(())
}

/// What the storage field asks before it keeps a typed folder: the folder is made when it
/// is missing, and the answer is the plain line that refuses it, or None when it is ready.
/// The field and every command that takes the folder share `ensure_dir`'s rules.
pub fn prepare_storage_folder(path: &str) -> Option<String> {
    ensure_dir(path).err()
}

const IMPORT_STAGING_PREFIX: &str = ".endstate-import-staging-";
const WRITE_CHECK_PREFIX: &str = ".endstate-write-check-";

/// Extensions that name a bare profile manifest, without the leading dot.
pub(crate) const MANIFEST_EXTENSIONS: [&str; 3] = ["json", "jsonc", "json5"];

fn unique_staging_name() -> String {
    unique_name(IMPORT_STAGING_PREFIX)
}

fn unique_name(prefix: &str) -> String {
    static NEXT_ID: AtomicU64 = AtomicU64::new(0);
    format!(
        "{}{}-{}",
        prefix,
        std::process::id(),
        NEXT_ID.fetch_add(1, Ordering::Relaxed)
    )
}

fn sanitize_file_name(file_name: &str, fallback: &str) -> String {
    let normalized = file_name.replace('\\', "/");
    let basename = normalized.rsplit('/').next().unwrap_or("");
    let sanitized = basename
        .chars()
        .map(|ch| {
            if ch.is_control() || matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
            {
                '_'
            } else {
                ch
            }
        })
        .collect::<String>();
    let sanitized = sanitized
        .trim_matches(|ch: char| ch == '.' || ch.is_whitespace())
        .to_string();

    let mut safe_name = if sanitized.is_empty() || matches!(sanitized.as_str(), "." | "..") {
        fallback.to_string()
    } else {
        sanitized
    };
    if windows_reserved_basename(&safe_name) {
        safe_name.insert(0, '_');
    }
    safe_name
}

fn windows_reserved_basename(component: &str) -> bool {
    let basename = component
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end_matches(['.', ' '])
        .to_ascii_uppercase();

    if matches!(basename.as_str(), "CON" | "PRN" | "AUX" | "NUL") {
        return true;
    }

    matches!(
        basename
            .strip_prefix("COM")
            .or_else(|| basename.strip_prefix("LPT")),
        Some("1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³")
    )
}

fn suffixed_file_name(file_name: &str, suffix: u32) -> String {
    if suffix == 0 {
        return file_name.to_string();
    }
    let path = Path::new(file_name);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("profile");
    let extension = path.extension().and_then(|value| value.to_str());

    match extension {
        Some(extension) if !extension.is_empty() => {
            format!("{}_{}.{}", stem, suffix, extension)
        }
        _ => format!("{}_{}", stem, suffix),
    }
}

fn validation_error(result: &ValidationResult) -> String {
    let reasons = result
        .errors
        .iter()
        .map(|error| error.message.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    if reasons.is_empty() {
        "Endstate can't use this file as a setup.".to_string()
    } else {
        reasons
    }
}

fn require_valid_profile(path: &Path) -> Result<(), String> {
    let path_string = path
        .to_str()
        .ok_or_else(|| "Invalid profile path encoding".to_string())?;
    let result = validate_profile(path_string)?;
    if result.valid {
        Ok(())
    } else {
        Err(validation_error(&result))
    }
}

fn create_staged_manifest(profiles_dir: &Path, content: &[u8]) -> Result<PathBuf, String> {
    require_full_folder_path(profiles_dir)?;
    fs::create_dir_all(profiles_dir)
        .map_err(|e| format!("Failed to create profiles directory: {}", e))?;

    for _ in 0..1000 {
        let candidate = profiles_dir.join(format!("{}.jsonc", unique_staging_name()));
        match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&candidate)
        {
            Ok(mut file) => {
                if let Err(e) = file.write_all(content) {
                    drop(file);
                    let _ = fs::remove_file(&candidate);
                    return Err(format!("Failed to write staged profile: {}", e));
                }
                return Ok(candidate);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Failed to create staged profile: {}", e)),
        }
    }

    Err("Failed to allocate a unique staged profile".to_string())
}

fn commit_manifest_bytes(
    content: &[u8],
    file_name: &str,
    profiles_dir: &Path,
) -> Result<String, String> {
    let safe_file_name = sanitize_file_name(file_name, "profile.jsonc");
    let staging_path = create_staged_manifest(profiles_dir, content)?;

    let result = (|| {
        require_valid_profile(&staging_path)?;

        for suffix in 0..=u32::MAX {
            let final_path = profiles_dir.join(suffixed_file_name(&safe_file_name, suffix));
            let final_path_string = final_path
                .to_str()
                .ok_or_else(|| "Invalid destination path encoding".to_string())?
                .to_string();
            match fs::hard_link(&staging_path, &final_path) {
                Ok(()) => {
                    let _ = fs::remove_file(&staging_path);
                    return Ok(final_path_string);
                }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(format!("Failed to commit imported profile: {}", e)),
            }
        }

        Err(format!(
            "Failed to find a collision-free destination for {}",
            safe_file_name
        ))
    })();

    if result.is_err() {
        let _ = fs::remove_file(&staging_path);
    }
    result
}

pub fn import_profile(source_path: &str, profiles_dir: &str) -> Result<String, String> {
    let source = Path::new(source_path);
    if !source.exists() || !source.is_file() {
        return Err("Source file does not exist".to_string());
    }
    let file_name = source
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Invalid source file name".to_string())?;
    let content = fs::read(source).map_err(|e| format!("Failed to read source profile: {}", e))?;
    commit_manifest_bytes(&content, file_name, Path::new(profiles_dir))
}

pub fn import_profile_text(
    content: &str,
    file_name: &str,
    profiles_dir: &str,
) -> Result<String, String> {
    commit_manifest_bytes(content.as_bytes(), file_name, Path::new(profiles_dir))
}

/// The endings that name a save file, without the dot. The ending alone decides: the app
/// copies, renames, lists and deletes a save file and gives its path to the engine. It never
/// reads what the file holds.
pub(crate) const SAVE_FILE_ENDINGS: [&str; 2] = ["endstate", "zip"];
/// The start of the name that the copy of a save file has while the engine reads it. No
/// listing shows a name that starts so.
const STAGED_SAVE_PREFIX: &str = ".endstate-import-";
/// How long a copy that a stopped import left behind stays in the folder.
const STAGED_SAVE_KEPT_FOR: std::time::Duration = std::time::Duration::from_secs(24 * 60 * 60);
const NOT_A_SAVE_FILE: &str = "This is no save file of Endstate.";

/// The ending of a save file's name, or none when the name is no save file's. The screen
/// asks the same of a name (`isBundlePath` in `profile-extensions.ts`).
pub(crate) fn save_file_ending(name: &str) -> Option<&'static str> {
    let name = name.trim().to_lowercase();
    SAVE_FILE_ENDINGS
        .into_iter()
        .find(|ending| name.ends_with(&format!(".{ending}")))
}

/// Copies a save file into the setups folder under a name that no listing shows, and gives
/// the path of the copy. The copy keeps the ending of the file.
fn stage_save(
    profiles_dir: &str,
    file_name: &str,
    write: impl FnOnce(&mut fs::File) -> std::io::Result<()>,
) -> Result<String, String> {
    let ending = save_file_ending(file_name).ok_or_else(|| NOT_A_SAVE_FILE.to_string())?;
    let profiles_dir = Path::new(profiles_dir);
    require_full_folder_path(profiles_dir)?;
    refuse_own_cache(&profiles_dir.join(file_name).to_string_lossy())?;
    fs::create_dir_all(profiles_dir)
        .map_err(|e| format!("Failed to create profiles directory: {}", e))?;

    for _ in 0..1000 {
        let name = format!("{}.{}", unique_name(STAGED_SAVE_PREFIX), ending);
        let candidate = profiles_dir.join(name);
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        // A save can hold private settings, so the copy is for its owner, as the engine makes a save.
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        let mut file = match options.open(&candidate) {
            Ok(file) => file,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Failed to create the copy of the save: {}", e)),
        };
        let written = write(&mut file);
        drop(file);
        let staged = written
            .map_err(|e| format!("Failed to copy the save: {}", e))
            .and_then(|()| {
                candidate
                    .to_str()
                    .map(str::to_string)
                    .ok_or_else(|| "Invalid destination path encoding".to_string())
            });
        if staged.is_err() {
            let _ = fs::remove_file(&candidate);
        }
        return staged;
    }

    Err("Failed to allocate a unique name for the copy of the save".to_string())
}

/// The first step of an import, for a file on this computer. See `keep_staged_save`.
pub fn stage_save_file(source_path: &str, profiles_dir: &str) -> Result<String, String> {
    let source = Path::new(source_path);
    if !source.is_file() {
        return Err("Source file does not exist".to_string());
    }
    let file_name = source
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Invalid source file name".to_string())?;
    stage_save(profiles_dir, file_name, |copy| {
        std::io::copy(&mut fs::File::open(source)?, copy).map(|_| ())
    })
}

/// The first step of an import, for bytes that arrive without a path.
pub fn stage_save_bytes(data: &str, file_name: &str, profiles_dir: &str) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};

    let bytes = STANDARD
        .decode(data)
        .map_err(|e| format!("Failed to decode the bytes of the save: {}", e))?;
    stage_save(profiles_dir, file_name, |copy| copy.write_all(&bytes))
}

/// The copy that `stage_save_file` or `stage_save_bytes` made in this folder. Any other path
/// is refused, so the commands that take one rename and remove nothing else.
fn staged_save(staged_path: &str, profiles_dir: &str) -> Result<PathBuf, String> {
    let refused = || "This is no copy of a save that Endstate made.".to_string();
    let staged = Path::new(staged_path);
    let name = staged
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(refused)?;
    if !name.starts_with(STAGED_SAVE_PREFIX) || save_file_ending(name).is_none() {
        return Err(refused());
    }
    // The folder is compared by its real path. The answer keeps the path as the caller gave it.
    let root = fs::canonicalize(profiles_dir).map_err(|_| refused())?;
    let folder = staged
        .parent()
        .and_then(|parent| fs::canonicalize(parent).ok())
        .ok_or_else(refused)?;
    if folder != root {
        return Err(refused());
    }
    Ok(Path::new(profiles_dir).join(name))
}

/// The last step of an import: the copy gets the name of the file. The rename replaces
/// nothing: a name that is taken gets `_1`, `_2` and so on before its ending. The answer is
/// the path that the save has now.
pub fn keep_staged_save(
    staged_path: &str,
    file_name: &str,
    profiles_dir: &str,
) -> Result<String, String> {
    let staged = staged_save(staged_path, profiles_dir)?;
    let ending = save_file_ending(file_name).ok_or_else(|| NOT_A_SAVE_FILE.to_string())?;
    let mut safe_file_name = sanitize_file_name(file_name, "");
    // A name that is only the ending loses its dot above.
    if save_file_ending(&safe_file_name).is_none() {
        safe_file_name = format!("save.{ending}");
    }
    if !fs::symlink_metadata(&staged).is_ok_and(|meta| meta.is_file()) {
        return Err("The copy of the save is gone. Import the file again.".to_string());
    }

    // If this ends early, the copy goes with it.
    let mut copy = tempfile::TempPath::try_from_path(&staged)
        .map_err(|e| format!("Failed to keep the imported save: {}", e))?;
    for suffix in 0..=u32::MAX {
        let final_path = Path::new(profiles_dir).join(suffixed_file_name(&safe_file_name, suffix));
        let final_path_string = final_path
            .to_str()
            .ok_or_else(|| "Invalid destination path encoding".to_string())?
            .to_string();
        // On Windows this is a native MoveFileEx without REPLACE_EXISTING. On Unix tempfile
        // uses a no-clobber rename or a link.
        match copy.persist_noclobber(&final_path) {
            Ok(()) => {
                // The link on Unix can leave the first name.
                let _ = fs::remove_file(&staged);
                return Ok(final_path_string);
            }
            Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => copy = e.path,
            Err(e) => return Err(format!("Failed to keep the imported save: {}", e.error)),
        }
    }

    Err(format!(
        "Failed to find a collision-free destination for {}",
        safe_file_name
    ))
}

/// Removes the copy of a save that the engine did not take. A copy that is gone already is no error.
pub fn discard_staged_save(staged_path: &str, profiles_dir: &str) -> Result<(), String> {
    let staged = staged_save(staged_path, profiles_dir)?;
    match fs::remove_file(&staged) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
            Err(format!("Failed to remove the copy of the save: {}", e))
        }
        _ => Ok(()),
    }
}

/// Removes the copies that stopped imports left in the setups folder more than a day ago.
/// The app runs this when it starts. A copy that cannot be removed stays; no listing shows it.
pub fn remove_old_staged_saves(profiles_dir: &str) -> Result<(), String> {
    require_full_folder_path(Path::new(profiles_dir))?;
    remove_staged_saves_older_than(Path::new(profiles_dir), STAGED_SAVE_KEPT_FOR);
    Ok(())
}

fn remove_staged_saves_older_than(profiles_dir: &Path, age: std::time::Duration) {
    let Ok(entries) = fs::read_dir(profiles_dir) else {
        return;
    };
    let now = std::time::SystemTime::now();
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !name.starts_with(STAGED_SAVE_PREFIX) || save_file_ending(&name).is_none() {
            continue;
        }
        // The metadata of a directory entry does not follow a link: only a plain file goes.
        let is_old = entry.metadata().is_ok_and(|meta| {
            meta.is_file()
                && meta
                    .modified()
                    .ok()
                    .and_then(|changed| now.duration_since(changed).ok())
                    .is_some_and(|since| since > age)
        });
        if is_old {
            let _ = fs::remove_file(entry.path());
        }
    }
}

pub fn list_manifest_files(directory: &str) -> Result<Vec<String>, String> {
    Ok(crate::storage::list_profile_entries(directory)?
        .into_iter()
        .filter(|entry| entry.availability == "local")
        .map(|entry| entry.path)
        .collect())
}

/// The page of the recovery key tells its states apart by the first two texts (`lookForKey` in
/// key-file.ts), so a file or folder that Endstate may not open must keep its own error.
pub fn read_text_file(path: &str) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => "File does not exist".to_string(),
        std::io::ErrorKind::InvalidData => "File is not text".to_string(),
        _ => format!("Failed to read file: {}", e),
    })
}

pub fn write_text_file(path: &str, content: &str) -> Result<(), String> {
    fs::write(path, content).map_err(|e| format!("Failed to write file: {}", e))
}

/// Gives a file new content in one step, and only when that content is on the disk. When the
/// power fails, the file is the old one or the new one, never half of one.
pub fn replace_text_file(path: &str, content: &str) -> Result<(), String> {
    use std::io::Write as _;
    let failed = |error: std::io::Error| format!("Failed to write file: {error}");
    let folder = Path::new(path).parent().ok_or("The file has no folder.")?;
    let mut file = tempfile::NamedTempFile::new_in(folder).map_err(failed)?;
    file.write_all(content.as_bytes()).map_err(failed)?;
    file.as_file().sync_all().map_err(failed)?;
    file.persist(path).map_err(|error| failed(error.error))?;
    Ok(())
}

/// Writes base64-encoded bytes to a file, creating its parent folders. The recovery-key dialog
/// uses it to save a generated PDF without a filesystem plugin in the webview.
pub fn write_file_base64(path: &str, data_base64: &str) -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    refuse_own_cache(path)?;
    let bytes = STANDARD
        .decode(data_base64)
        .map_err(|e| format!("Failed to decode base64: {}", e))?;
    if let Some(parent) = Path::new(path).parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent directory: {}", e))?;
        }
    }
    fs::write(path, bytes).map_err(|e| format!("Failed to write file: {}", e))
}

/// Opens an existing folder in the system file manager. Anything else is
/// refused, so the webview cannot start a file, a `file:` link or an app URL
/// scheme through this command either.
pub fn open_folder(path: &str) -> Result<(), String> {
    if !is_openable_folder(path) {
        return Err("Only an existing folder can be opened.".to_string());
    }
    open_with_system_handler(path).map_err(|e| format!("Failed to open folder: {}", e))
}

/// Opens a web link or a folder in the system's default handler, for the app's
/// own screens (checkout, billing, a self-hosted endpoint, a restored folder).
///
/// This replaces the shell plugin's `open`, which started the handler with the
/// app's own environment and so failed from an AppImage. Anything that is not an
/// `http(s)` link or an existing folder is refused: the webview must not be able
/// to start an arbitrary file, a `file:` link or an app-specific URL scheme.
pub fn open_external(target: &str) -> Result<(), String> {
    // The serialized form is what reaches the handler, so a character that the
    // handler's own command-line parser would read, such as `"`, arrives escaped.
    let handed_over = match web_link(target) {
        Some(link) => link,
        None if is_openable_folder(target) => target.to_string(),
        None => return Err("Only web links and existing folders can be opened.".to_string()),
    };
    open_with_system_handler(&handed_over).map_err(|e| format!("Failed to open the link: {}", e))
}

/// The serialized `http(s)` link for `target`, or None for anything else.
fn web_link(target: &str) -> Option<String> {
    if target.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let lowered = target.to_ascii_lowercase();
    let rest = lowered
        .strip_prefix("https://")
        .or_else(|| lowered.strip_prefix("http://"))?;
    // The parser reads `https:///host` and `https:\\host` as `https://host`; the
    // app never writes a link that way, so it is refused as written.
    if rest.is_empty() || rest.starts_with(['/', '\\']) {
        return None;
    }
    let link = url::Url::parse(target).ok()?;
    let web = matches!(link.scheme(), "http" | "https");
    (web && link.host_str().is_some_and(|host| !host.is_empty())).then(|| link.to_string())
}

/// Whether `path` names an existing folder that is safe to hand to the system
/// opener. A UNC share is a valid storage folder, so it stays openable: the
/// storage commands already reach the same host. The storage field refuses the same
/// names (`require_full_folder_path`), so a kept folder is always one that opens.
fn is_openable_folder(path: &str) -> bool {
    let folder = Path::new(path);
    !is_app_bundle(folder)
        && !has_control_character(folder)
        && folder.is_absolute()
        && folder.is_dir()
}

/// Hands `target` to the system opener. A Linux AppImage passes the opener a
/// clean environment, without its mount entries and without APPDIR and APPIMAGE.
#[cfg(target_os = "linux")]
fn open_with_system_handler(target: &str) -> std::io::Result<()> {
    use std::process::Stdio;
    // The crate's list is xdg-open, then gio, gnome-open and kde-open (wslview first on WSL),
    // so a desktop without xdg-open still opens the target. An opener that starts and then
    // fails is not retried: its exit status arrives after this returns.
    let mut last_error = None;
    for mut command in open::commands(target) {
        crate::child_env::clean_environment(&mut command, crate::child_env::Child::Opener);
        command
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        match command.spawn() {
            Ok(mut child) => {
                // The opener exits once it has passed the target on; reap it so a long
                // session does not accumulate defunct processes.
                std::thread::spawn(move || {
                    let _ = child.wait();
                });
                return Ok(());
            }
            Err(error) => last_error = Some(error),
        }
    }
    Err(last_error
        .unwrap_or_else(|| std::io::Error::new(std::io::ErrorKind::NotFound, "no opener found")))
}

/// Windows (ShellExecute) and macOS (`open`) open the target as the shell plugin did.
#[cfg(not(target_os = "linux"))]
fn open_with_system_handler(target: &str) -> std::io::Result<()> {
    open::that_detached(target)
}

pub fn write_text_file_debug(filename: &str, content: &str) -> Result<String, String> {
    #[cfg(debug_assertions)]
    {
        let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
        let debug_dir = std::path::PathBuf::from(&local_app_data)
            .join("Endstate")
            .join("debug");
        std::fs::create_dir_all(&debug_dir)
            .map_err(|e| format!("Failed to create debug dir: {}", e))?;
        let path = debug_dir.join(filename);
        std::fs::write(&path, content).map_err(|e| format!("Failed to write debug file: {}", e))?;
        Ok(path.display().to_string())
    }
    #[cfg(not(debug_assertions))]
    {
        let _ = (filename, content);
        Ok("debug writing disabled in release".to_string())
    }
}

/// Strip JSONC comments (// and /* */) from content.
pub fn strip_jsonc_comments(content: &str) -> String {
    let mut result = String::with_capacity(content.len());
    let mut chars = content.chars().peekable();
    let mut in_string = false;
    let mut escape_next = false;
    while let Some(c) = chars.next() {
        if escape_next {
            result.push(c);
            escape_next = false;
            continue;
        }
        if c == '\\' && in_string {
            result.push(c);
            escape_next = true;
            continue;
        }
        if c == '"' && !escape_next {
            in_string = !in_string;
            result.push(c);
            continue;
        }
        if !in_string && c == '/' {
            if let Some(&next) = chars.peek() {
                if next == '/' {
                    chars.next();
                    while let Some(&ch) = chars.peek() {
                        if ch == '\n' {
                            break;
                        }
                        chars.next();
                    }
                    continue;
                } else if next == '*' {
                    chars.next();
                    while let Some(ch) = chars.next() {
                        if ch == '*' {
                            if let Some(&'/') = chars.peek() {
                                chars.next();
                                break;
                            }
                        }
                    }
                    continue;
                }
            }
        }
        result.push(c);
    }
    result
}

fn required_object<'a>(
    object: &'a serde_json::Map<String, serde_json::Value>,
    field: &str,
) -> Result<&'a serde_json::Map<String, serde_json::Value>, String> {
    object
        .get(field)
        .and_then(serde_json::Value::as_object)
        .ok_or_else(|| format!("required field {field:?} must be an object"))
}

fn required_array<'a>(
    object: &'a serde_json::Map<String, serde_json::Value>,
    field: &str,
) -> Result<&'a Vec<serde_json::Value>, String> {
    object
        .get(field)
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| format!("required field {field:?} must be an array"))
}

fn required_string<'a>(
    object: &'a serde_json::Map<String, serde_json::Value>,
    field: &str,
) -> Result<&'a str, String> {
    object
        .get(field)
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| format!("required field {field:?} must be a string"))
}

fn stable_manifest_id(value: &str) -> bool {
    let mut characters = value.chars();
    if !matches!(characters.next(), Some('a'..='z')) {
        return false;
    }

    let mut separator = false;
    for character in characters {
        if character.is_ascii_lowercase() || character.is_ascii_digit() {
            separator = false;
        } else if matches!(character, '-' | '.' | '_') && !separator {
            separator = true;
        } else {
            return false;
        }
    }
    !separator
}

fn lowercase_sha256(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || matches!(byte, b'a'..=b'f'))
}

fn normalize_numeric_manifest_version(value: &str) -> Option<String> {
    let mut components = Vec::new();
    for component in value.trim().split('.') {
        if component.is_empty() || !component.bytes().all(|byte| byte.is_ascii_digit()) {
            return None;
        }
        let normalized = component.trim_start_matches('0');
        components.push(if normalized.is_empty() {
            "0".to_string()
        } else {
            normalized.to_string()
        });
    }
    while components.len() > 1 && components.last().map(String::as_str) == Some("0") {
        components.pop();
    }
    Some(components.join("."))
}

fn portable_manifest_path(value: &str) -> bool {
    value == value.trim()
        && !value.is_empty()
        && value != "."
        && !value.starts_with('/')
        && !value.starts_with('~')
        && !value.contains(['\\', ':', '$', '%'])
        && value
            .split('/')
            .all(|component| !component.is_empty() && !matches!(component, "." | ".."))
}

/// Mirror of the engine's `validateConfigPayloadRoot`
/// (go-engine/internal/manifest/manifest_v2.go).
///
/// The on-disk payload directory is deliberately NOT the capture identity.
/// Engine v2.27.5 (Artexis10/endstate#188) renamed payload folders to a readable
/// module label plus a short hash — `configs/powertoys-135f78ef/` instead of an
/// opaque `configs/legacy-<64hex>/` — so a bundle zip can be hand-edited, and
/// relaxed its own validations to require only a single safe directory under
/// `configs/`. Identity still travels in `captureId` / `legacyCaptureId`.
///
/// Pinning `payloadRoot` to `configs/<captureId>` here rejected every bundle
/// captured by engine >= 2.27.5, so importing a freshly captured profile failed.
fn validate_config_payload_root(payload_root: &str) -> Result<(), String> {
    if !portable_manifest_path(payload_root) {
        return Err("must be a portable path".to_string());
    }
    let Some(segment) = payload_root.strip_prefix("configs/") else {
        return Err("must be a directory under configs/".to_string());
    };
    if segment.is_empty() || segment.contains('/') {
        return Err("must be a single directory under configs/".to_string());
    }
    Ok(())
}

fn validate_v2_config_captures(
    manifest: &serde_json::Map<String, serde_json::Value>,
) -> Result<(), String> {
    let captures = required_array(manifest, "configCaptures")?;
    if captures.is_empty() {
        return Err("manifest version 2 requires at least one configCapture".to_string());
    }

    let mut capture_ids = std::collections::HashSet::new();
    let mut payload_roots = std::collections::HashSet::new();
    for (capture_index, capture_value) in captures.iter().enumerate() {
        let capture = capture_value
            .as_object()
            .ok_or_else(|| format!("configCaptures[{capture_index}] must be an object"))?;
        let capture_id = required_string(capture, "captureId")?;
        let module_id = required_string(capture, "moduleId")?;
        let config_set_id = required_string(capture, "configSetId")?;
        let source = required_object(capture, "sourceInstance")?;
        let source_id = required_string(source, "id")?;
        let detector_id = required_string(source, "detectorId")?;
        let raw_version = required_string(source, "rawVersion")?;
        let normalized_version = required_string(source, "normalizedVersion")?;
        let source_generation = required_string(capture, "sourceGeneration")?;

        for (field, value) in [
            ("captureId", capture_id),
            ("moduleId", module_id),
            ("configSetId", config_set_id),
            ("sourceInstance.id", source_id),
            ("sourceInstance.detectorId", detector_id),
            ("sourceGeneration", source_generation),
        ] {
            if !stable_manifest_id(value) {
                return Err(format!(
                    "configCaptures[{capture_index}].{field} {value:?} is not stable lowercase identifier syntax"
                ));
            }
        }
        if !capture_ids.insert(capture_id) {
            return Err(format!("duplicate captureId {capture_id:?}"));
        }

        match normalize_numeric_manifest_version(raw_version) {
            Some(expected) if normalized_version != expected => {
                return Err(format!(
                    "configCaptures[{capture_index}].sourceInstance.normalizedVersion must be canonical {expected:?}"
                ));
            }
            None if !normalized_version.is_empty() => {
                return Err(format!(
                    "configCaptures[{capture_index}].sourceInstance.normalizedVersion must be empty for a nonnumeric rawVersion"
                ));
            }
            _ => {}
        }

        let evidence = required_object(source, "evidence")?;
        for field in ["appId", "backend", "platform", "ref", "driver"] {
            if evidence.get(field).is_some_and(|value| !value.is_string()) {
                return Err(format!(
                    "configCaptures[{capture_index}].sourceInstance.evidence.{field} must be a string"
                ));
            }
        }
        let capture_module = required_object(capture, "captureModule")?;
        let module_schema = capture_module
            .get("schemaVersion")
            .and_then(serde_json::Value::as_i64);
        match required_string(evidence, "type")? {
            "package" => {
                for field in ["backend", "ref"] {
                    if required_string(evidence, field)?.trim().is_empty() {
                        return Err(format!(
                            "configCaptures[{capture_index}].sourceInstance.evidence package {field} must not be empty"
                        ));
                    }
                }
            }
            "path" => {}
            // A setting of the Linux desktop itself. It names no package.
            "desktop" => {
                let text = |field: &str| {
                    evidence
                        .get(field)
                        .and_then(serde_json::Value::as_str)
                        .unwrap_or_default()
                };
                if module_schema != Some(3)
                    || !matches!(text("backend"), "gsettings" | "kconfig")
                    || text("platform") != "linux"
                    || ["appId", "ref", "driver"]
                        .iter()
                        .any(|field| !text(field).is_empty())
                {
                    return Err(format!(
                        "configCaptures[{capture_index}].sourceInstance.evidence desktop requires a Linux desktop backend without package identity"
                    ));
                }
            }
            unsupported => {
                return Err(format!(
                    "configCaptures[{capture_index}].sourceInstance.evidence.type {unsupported:?} is unsupported"
                ));
            }
        }

        let fingerprint = required_string(capture, "sourceGenerationFingerprint")?;
        if !lowercase_sha256(fingerprint) {
            return Err(format!(
                "configCaptures[{capture_index}].sourceGenerationFingerprint must be lowercase 64-hex SHA-256"
            ));
        }

        match module_schema {
            Some(2) => {
                if capture
                    .get("sourcePlatform")
                    .and_then(serde_json::Value::as_str)
                    .is_some_and(|platform| !platform.is_empty())
                {
                    return Err(format!(
                        "configCaptures[{capture_index}].sourcePlatform requires captureModule.schemaVersion 3"
                    ));
                }
            }
            // Such a module exists for several systems, so the capture names the one it is from.
            Some(3) => {
                let source_platform = required_string(capture, "sourcePlatform")?;
                if !matches!(source_platform, "windows" | "linux" | "darwin") {
                    return Err(format!(
                        "configCaptures[{capture_index}].sourcePlatform {source_platform:?} is unsupported"
                    ));
                }
                if evidence
                    .get("platform")
                    .and_then(serde_json::Value::as_str)
                    .is_some_and(|platform| !platform.is_empty() && platform != source_platform)
                {
                    return Err(format!(
                        "configCaptures[{capture_index}].sourceInstance.evidence.platform must match sourcePlatform"
                    ));
                }
            }
            _ => {
                return Err(format!(
                    "configCaptures[{capture_index}].captureModule.schemaVersion must be the integer 2 or 3"
                ));
            }
        }
        let content_hash = required_string(capture_module, "contentHash")?;
        if !lowercase_sha256(content_hash) {
            return Err(format!(
                "configCaptures[{capture_index}].captureModule.contentHash must be lowercase 64-hex SHA-256"
            ));
        }
        let snapshot_path = required_string(capture_module, "snapshotPath")?;
        if !portable_manifest_path(snapshot_path)
            || !snapshot_path.starts_with("provenance/modules/")
        {
            return Err(format!(
                "configCaptures[{capture_index}].captureModule.snapshotPath must be a portable path under provenance/modules/"
            ));
        }

        let payload_root = required_string(capture, "payloadRoot")?;
        if let Err(reason) = validate_config_payload_root(payload_root) {
            return Err(format!(
                "configCaptures[{capture_index}].payloadRoot {payload_root:?} {reason}"
            ));
        }
        // Identity no longer implies the directory, so uniqueness has to be
        // asserted directly (the engine grew the same guard in #188).
        if !payload_roots.insert(payload_root) {
            return Err(format!("duplicate payloadRoot {payload_root:?}"));
        }

        let payload_manifest = required_array(capture, "payloadManifest")?;
        let mut previous_path: Option<&str> = None;
        for (entry_index, entry_value) in payload_manifest.iter().enumerate() {
            let entry = entry_value.as_object().ok_or_else(|| {
                format!(
                    "configCaptures[{capture_index}].payloadManifest[{entry_index}] must be an object"
                )
            })?;
            let relative_path = required_string(entry, "relativePath")?;
            if !portable_manifest_path(relative_path) {
                return Err(format!(
                    "configCaptures[{capture_index}].payloadManifest[{entry_index}].relativePath must be portable"
                ));
            }
            if previous_path.is_some_and(|previous| relative_path <= previous) {
                return Err(format!(
                    "configCaptures[{capture_index}].payloadManifest entries must be unique and sorted by relativePath"
                ));
            }
            previous_path = Some(relative_path);

            if !matches!(
                entry.get("size").and_then(serde_json::Value::as_i64),
                Some(0..)
            ) {
                return Err(format!(
                    "configCaptures[{capture_index}].payloadManifest[{entry_index}].size must be a nonnegative integer"
                ));
            }
            let sha256 = required_string(entry, "sha256")?;
            if !lowercase_sha256(sha256) {
                return Err(format!(
                    "configCaptures[{capture_index}].payloadManifest[{entry_index}].sha256 must be lowercase 64-hex SHA-256"
                ));
            }
        }
    }
    Ok(())
}

fn v1_optional_array<'a>(
    manifest: &'a serde_json::Map<String, serde_json::Value>,
    field: &str,
) -> Result<&'a [serde_json::Value], String> {
    match manifest.get(field) {
        None | Some(serde_json::Value::Null) => Ok(&[]),
        Some(value) => value
            .as_array()
            .map(Vec::as_slice)
            .ok_or_else(|| format!("field {field:?} must be an array")),
    }
}

fn validate_v1_config_boundaries(
    manifest: &serde_json::Map<String, serde_json::Value>,
) -> Result<(), (&'static str, String)> {
    let captures = v1_optional_array(manifest, "configCaptures")
        .map_err(|message| ("INVALID_CONFIG_CAPTURE", message))?;
    if !captures.is_empty() {
        return Err((
            "CONFIG_CAPTURES_REQUIRE_V2",
            "nonempty configCaptures requires manifest version 2".to_string(),
        ));
    }

    let lanes = v1_optional_array(manifest, "legacyConfigLanes")
        .map_err(|message| ("INVALID_CONFIG_CAPTURE", message))?;
    if !lanes.is_empty() {
        return Err((
            "INVALID_CONFIG_CAPTURE",
            "nonempty legacyConfigLanes requires manifest version 2".to_string(),
        ));
    }

    let restores = v1_optional_array(manifest, "restore")
        .map_err(|message| ("INVALID_CONFIG_CAPTURE", message))?;
    for (index, restore_value) in restores.iter().enumerate() {
        let restore = restore_value.as_object().ok_or_else(|| {
            (
                "INVALID_CONFIG_CAPTURE",
                format!("restore[{index}] must be an object"),
            )
        })?;
        if let Some(value) = restore.get("fromModule") {
            if !value.is_null() && !value.is_string() {
                return Err((
                    "INVALID_CONFIG_CAPTURE",
                    format!("restore[{index}].fromModule must be a string"),
                ));
            }
        }
        match restore.get("legacyCaptureId") {
            None | Some(serde_json::Value::Null) => {}
            Some(value) => {
                let attribution = value.as_str().ok_or_else(|| {
                    (
                        "INVALID_CONFIG_CAPTURE",
                        format!("restore[{index}].legacyCaptureId must be a string"),
                    )
                })?;
                if !attribution.trim().is_empty() {
                    return Err((
                        "INVALID_CONFIG_CAPTURE",
                        format!("restore[{index}].legacyCaptureId requires manifest version 2"),
                    ));
                }
            }
        }
    }
    Ok(())
}

fn v2_optional_array<'a>(
    manifest: &'a serde_json::Map<String, serde_json::Value>,
    field: &str,
) -> Result<&'a [serde_json::Value], String> {
    match manifest.get(field) {
        None => Ok(&[]),
        Some(value) => value
            .as_array()
            .map(Vec::as_slice)
            .ok_or_else(|| format!("field {field:?} must be a non-null array")),
    }
}

fn optional_restore_string<'a>(
    restore: &'a serde_json::Map<String, serde_json::Value>,
    field: &str,
    index: usize,
) -> Result<&'a str, String> {
    match restore.get(field) {
        None | Some(serde_json::Value::Null) => Ok(""),
        Some(value) => value
            .as_str()
            .ok_or_else(|| format!("restore[{index}].{field} must be a string")),
    }
}

fn validate_restore_field_types(
    restore: &serde_json::Map<String, serde_json::Value>,
    index: usize,
) -> Result<(), String> {
    for field in [
        "type",
        "source",
        "target",
        "pattern",
        "reason",
        "fromModule",
        "legacyCaptureId",
        "key",
        "valueName",
        "valueType",
        "data",
    ] {
        optional_restore_string(restore, field, index)?;
    }
    for field in ["backup", "optional"] {
        if let Some(value) = restore.get(field) {
            if !value.is_null() && !value.is_boolean() {
                return Err(format!("restore[{index}].{field} must be a boolean"));
            }
        }
    }
    if let Some(exclude) = restore.get("exclude") {
        if !exclude.is_null()
            && !exclude
                .as_array()
                .is_some_and(|values| values.iter().all(serde_json::Value::is_string))
        {
            return Err(format!(
                "restore[{index}].exclude must be an array of strings"
            ));
        }
    }
    Ok(())
}

fn portable_roots_overlap(left: &str, right: &str) -> bool {
    let left = left.to_lowercase();
    let right = right.to_lowercase();
    left == right || left.starts_with(&(right.clone() + "/")) || right.starts_with(&(left + "/"))
}

fn normalize_legacy_restore_source(source: &str) -> Result<String, String> {
    let portable = source.trim().replace('\\', "/");
    let portable = portable.strip_prefix("./").unwrap_or(&portable);
    if !portable_manifest_path(portable) {
        return Err("source is not a portable ordinary restore path".to_string());
    }
    Ok(portable.to_string())
}

fn validate_v2_legacy_isolation(
    manifest: &serde_json::Map<String, serde_json::Value>,
) -> Result<(), String> {
    let captures = required_array(manifest, "configCaptures")?;
    let mut all_capture_ids = std::collections::HashSet::new();
    let mut generation_modules = std::collections::HashSet::new();
    let mut protected_roots = Vec::new();
    for capture_value in captures {
        let capture = capture_value
            .as_object()
            .ok_or_else(|| "configCapture must be an object".to_string())?;
        let capture_id = required_string(capture, "captureId")?;
        let module_id = required_string(capture, "moduleId")?;
        let payload_root = required_string(capture, "payloadRoot")?;
        all_capture_ids.insert(capture_id);
        generation_modules.insert(module_id);
        protected_roots.push(payload_root);
    }

    let lanes = v2_optional_array(manifest, "legacyConfigLanes")?;
    let mut lane_by_id = std::collections::HashMap::new();
    let mut legacy_modules = std::collections::HashSet::new();
    for (index, lane_value) in lanes.iter().enumerate() {
        let lane = lane_value
            .as_object()
            .ok_or_else(|| format!("legacyConfigLanes[{index}] must be an object"))?;
        let capture_id = required_string(lane, "captureId")?;
        let module_id = required_string(lane, "moduleId")?;
        let payload_root = required_string(lane, "payloadRoot")?;
        if !stable_manifest_id(capture_id) || !stable_manifest_id(module_id) {
            return Err(format!(
                "legacyConfigLanes[{index}] has an invalid captureId or moduleId"
            ));
        }
        if lane
            .get("moduleSchemaVersion")
            .and_then(serde_json::Value::as_i64)
            != Some(1)
        {
            return Err(format!(
                "legacyConfigLanes[{index}].moduleSchemaVersion must be the integer 1"
            ));
        }
        if let Err(reason) = validate_config_payload_root(payload_root) {
            return Err(format!(
                "legacyConfigLanes[{index}].payloadRoot {payload_root:?} {reason}"
            ));
        }
        if !all_capture_ids.insert(capture_id) {
            return Err(format!(
                "duplicate captureId {capture_id:?} across config captures and legacy lanes"
            ));
        }
        if !legacy_modules.insert(module_id) {
            return Err(format!("duplicate legacy lane moduleId {module_id:?}"));
        }
        if generation_modules.contains(module_id) {
            return Err(format!(
                "module {module_id:?} cannot have both generation and legacy lanes"
            ));
        }
        if protected_roots
            .iter()
            .any(|existing| portable_roots_overlap(existing, payload_root))
        {
            return Err(format!(
                "legacy payload root {payload_root:?} overlaps a protected config root"
            ));
        }

        lane_by_id.insert(capture_id, (module_id, payload_root));
        protected_roots.push(payload_root);
    }

    let config_modules = v2_optional_array(manifest, "configModules")?;
    let mut listed_modules = std::collections::HashSet::new();
    for (index, module_value) in config_modules.iter().enumerate() {
        let module_id = module_value
            .as_str()
            .ok_or_else(|| format!("configModules[{index}] must be a string"))?;
        if !stable_manifest_id(module_id) {
            return Err(format!("configModules[{index}] is not a stable module ID"));
        }
        if !listed_modules.insert(module_id) {
            return Err(format!(
                "configModules contains duplicate module {module_id:?}"
            ));
        }
    }
    if listed_modules != legacy_modules {
        return Err("configModules must exactly equal the legacy lane module set".to_string());
    }

    let restores = v2_optional_array(manifest, "restore")?;
    let mut used_lanes = std::collections::HashSet::new();
    for (index, restore_value) in restores.iter().enumerate() {
        let restore = restore_value
            .as_object()
            .ok_or_else(|| format!("restore[{index}] must be an object"))?;
        validate_restore_field_types(restore, index)?;
        let legacy_capture_id = optional_restore_string(restore, "legacyCaptureId", index)?;
        let from_module = optional_restore_string(restore, "fromModule", index)?;
        let source = optional_restore_string(restore, "source", index)?;

        if legacy_capture_id.is_empty() && from_module.is_empty() {
            if !source.trim().is_empty() {
                let source = normalize_legacy_restore_source(source)?;
                if protected_roots
                    .iter()
                    .any(|root| portable_roots_overlap(&source, root))
                {
                    return Err(format!(
                        "restore[{index}].source must not overlap a protected config payload root"
                    ));
                }
            }
            continue;
        }

        if !stable_manifest_id(legacy_capture_id) {
            return Err(format!(
                "restore[{index}].legacyCaptureId must identify one legacy lane"
            ));
        }
        let (lane_module, lane_root) = lane_by_id.get(legacy_capture_id).ok_or_else(|| {
            format!(
                "restore[{index}].legacyCaptureId {legacy_capture_id:?} does not resolve to a legacy lane"
            )
        })?;
        if from_module != *lane_module {
            return Err(format!(
                "restore[{index}].fromModule {from_module:?} does not match legacy lane module {lane_module:?}"
            ));
        }
        if !source.trim().is_empty() {
            let source = normalize_legacy_restore_source(source)?;
            if source != *lane_root && !source.starts_with(&format!("{lane_root}/")) {
                return Err(format!(
                    "restore[{index}].source must remain under legacy payload root {lane_root:?}"
                ));
            }
        }
        used_lanes.insert(legacy_capture_id);
    }
    for capture_id in lane_by_id.keys() {
        if !used_lanes.contains(capture_id) {
            return Err(format!(
                "legacy lane {capture_id:?} is not used by any flat restore entry"
            ));
        }
    }
    Ok(())
}

/// The two version failures share this line; the validator's messages are shown to a person as they are.
const UNSUPPORTED_VERSION_LINE: &str = "This file's setup version isn't one Endstate reads.";
/// A number above the ones that this app knows comes from a later Endstate.
const NEWER_VERSION_LINE: &str =
    "A newer version of Endstate made this setup. Update Endstate to use it.";
/// The version of a save with an app that is left out or waits. Its `form` says how to read the rest.
const CHOICES_VERSION: i64 = 3;

/// Every refusal of the saved app settings shares this line; the validator's messages are shown to a person as they are.
const CONFIG_CAPTURE_LINE: &str =
    "This setup's saved app settings can't be read. Capture the setup again on the computer that made it.";

/// Pure validation of a profile manifest object.
pub fn validate_profile_object(json: &serde_json::Value) -> ValidationResult {
    let mut errors = Vec::new();
    let obj = match json.as_object() {
        Some(o) => o,
        None => {
            return ValidationResult {
                valid: false,
                errors: vec![ValidationError {
                    code: "NOT_AN_OBJECT".to_string(),
                    message: "This file isn't an Endstate setup.".to_string(),
                }],
                summary: None,
            };
        }
    };
    let version = match obj.get("version") {
        Some(v) => v,
        None => {
            return ValidationResult {
                valid: false,
                errors: vec![ValidationError {
                    code: "MISSING_VERSION".to_string(),
                    message: "This file has no setup version, so it isn't an Endstate setup."
                        .to_string(),
                }],
                summary: None,
            };
        }
    };
    let version_num = match version.as_i64() {
        Some(v) => v,
        None if version.is_number() => {
            return ValidationResult {
                valid: false,
                errors: vec![ValidationError {
                    code: "UNSUPPORTED_VERSION".to_string(),
                    message: UNSUPPORTED_VERSION_LINE.to_string(),
                }],
                summary: None,
            };
        }
        None => {
            return ValidationResult {
                valid: false,
                errors: vec![ValidationError {
                    code: "INVALID_VERSION_TYPE".to_string(),
                    message: "This file's setup version isn't a number.".to_string(),
                }],
                summary: None,
            };
        }
    };
    let form = match version_num {
        CHOICES_VERSION => obj.get("form").and_then(serde_json::Value::as_i64),
        number => Some(number),
    };
    let Some(form) = form.filter(|form| matches!(form, 1 | 2)) else {
        let line = if version_num > CHOICES_VERSION {
            NEWER_VERSION_LINE
        } else {
            UNSUPPORTED_VERSION_LINE
        };
        return ValidationResult {
            valid: false,
            errors: vec![ValidationError {
                code: "UNSUPPORTED_VERSION".to_string(),
                message: line.to_string(),
            }],
            summary: None,
        };
    };
    let config_validation = if form == 1 {
        validate_v1_config_boundaries(obj)
    } else {
        validate_v2_config_captures(obj)
            .and_then(|_| validate_v2_legacy_isolation(obj))
            .map_err(|message| ("INVALID_CONFIG_CAPTURE", message))
    };
    if let Err((code, detail)) = config_validation {
        // A person gets the one plain line. The field-level reason goes to stderr, which a dev run
        // and a Linux terminal show; a Windows release build has no console, so it is not kept there.
        eprintln!("Setup file refused ({code}): {detail}");
        return ValidationResult {
            valid: false,
            errors: vec![ValidationError {
                code: code.to_string(),
                message: CONFIG_CAPTURE_LINE.to_string(),
            }],
            summary: None,
        };
    }
    let apps = match obj.get("apps") {
        Some(a) => a,
        None => {
            return ValidationResult {
                valid: false,
                errors: vec![ValidationError {
                    code: "MISSING_APPS".to_string(),
                    message: "This setup has no apps list.".to_string(),
                }],
                summary: None,
            };
        }
    };
    let apps_array = match apps.as_array() {
        Some(a) => a,
        None => {
            return ValidationResult {
                valid: false,
                errors: vec![ValidationError {
                    code: "INVALID_APPS_TYPE".to_string(),
                    message: "This setup's apps entry isn't a list.".to_string(),
                }],
                summary: None,
            };
        }
    };
    for app in apps_array {
        if let Some(app_obj) = app.as_object() {
            if !app_obj.contains_key("id")
                || app_obj
                    .get("id")
                    .map(|v| v.as_str().unwrap_or("").is_empty())
                    .unwrap_or(true)
            {
                errors.push(ValidationError {
                    code: "INVALID_APP_ENTRY".to_string(),
                    message: "An app in this setup has no id.".to_string(),
                });
            }
        }
    }
    let name = obj
        .get("name")
        .and_then(|n| n.as_str())
        .unwrap_or("")
        .to_string();
    let captured = obj
        .get("captured")
        .and_then(|c| c.as_str())
        .map(|s| s.to_string());
    ValidationResult {
        valid: true,
        errors,
        summary: Some(ProfileSummary {
            name,
            version: form as i32,
            app_count: apps_array.len() as i32,
            captured,
        }),
    }
}

/// Validate a profile manifest file.
pub fn validate_profile(path: &str) -> Result<ValidationResult, String> {
    let file_path = Path::new(path);
    if !file_path.exists() {
        return Ok(ValidationResult {
            valid: false,
            errors: vec![ValidationError {
                code: "FILE_NOT_FOUND".to_string(),
                message: "This file doesn't exist.".to_string(),
            }],
            summary: None,
        });
    }
    if !file_path.is_file() {
        return Ok(ValidationResult {
            valid: false,
            errors: vec![ValidationError {
                code: "NOT_A_FILE".to_string(),
                message: "That path isn't a file.".to_string(),
            }],
            summary: None,
        });
    }
    let content = match fs::read_to_string(file_path) {
        Ok(c) => c,
        Err(_) => {
            return Ok(ValidationResult {
                valid: false,
                errors: vec![ValidationError {
                    code: "READ_ERROR".to_string(),
                    message: "Endstate can't read this file.".to_string(),
                }],
                summary: None,
            });
        }
    };
    let json_content = strip_jsonc_comments(&content);
    let json: serde_json::Value = match serde_json::from_str(&json_content) {
        Ok(j) => j,
        Err(_) => {
            return Ok(ValidationResult {
                valid: false,
                errors: vec![ValidationError {
                    code: "PARSE_ERROR".to_string(),
                    message: "This file isn't valid JSON, so Endstate can't read it.".to_string(),
                }],
                summary: None,
            });
        }
    };
    Ok(validate_profile_object(&json))
}

#[cfg(test)]
mod profile_validation_tests {
    use super::{
        copy_file, discard_staged_save, ensure_dir, import_profile, import_profile_text,
        keep_staged_save, list_manifest_files, prepare_storage_folder, remove_old_staged_saves,
        remove_staged_saves_older_than, require_full_folder_path, stage_save_bytes,
        stage_save_file, validate_config_payload_root, validate_profile, validate_profile_object,
        write_file_base64, NEWER_VERSION_LINE, UNSUPPORTED_VERSION_LINE,
    };
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use serde_json::json;
    use std::collections::HashSet;
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::{Arc, Barrier};
    use std::time::{Duration, SystemTime};

    const VALID_V1: &str = r#"{"version":1,"name":"legacy","apps":[]}"#;
    const VALID_V2: &str = r#"{
        "version": 2,
        "name": "capture",
        "apps": [],
        "configCaptures": [{
            "captureId": "fixture-stable-preferences-installed",
            "moduleId": "apps.fixture-stable",
            "configSetId": "preferences",
            "sourceInstance": {
                "id": "installed",
                "detectorId": "installed-package",
                "rawVersion": "1.4.0",
                "normalizedVersion": "1.4",
                "evidence": {
                    "type": "package",
                    "backend": "winget",
                    "platform": "windows",
                    "ref": "Fixture.Stable"
                }
            },
            "sourceGeneration": "g1",
            "sourceGenerationFingerprint": "da190fe4fcbe22d2d49e60062fdd0b35bde8a3488390a2d8384dbf28792a2458",
            "captureModule": {
                "schemaVersion": 2,
                "contentHash": "0c2c1430dcf9dd86c9bbd15945e342c40c28ea2117a8aee853dc7b5fcd485ed3",
                "snapshotPath": "provenance/modules/apps.fixture-stable.json"
            },
            "payloadRoot": "configs/fixture-stable-preferences-installed",
            "payloadManifest": [{
                "relativePath": "settings.json",
                "size": 22,
                "sha256": "27dafb2742d0da69a49cc8d206fc9cc429feff09cc3738addcf590d9c4358f97"
            }]
        }]
    }"#;
    const INCOMPLETE_V2: &str = r#"{"version":2,"name":"incomplete","apps":[]}"#;

    fn valid_v2_value() -> serde_json::Value {
        serde_json::from_str(VALID_V2).expect("parse valid v2 fixture")
    }

    fn valid_v2_with_name(name: &str) -> String {
        let mut value = valid_v2_value();
        value
            .as_object_mut()
            .expect("v2 object")
            .insert("name".to_string(), json!(name));
        serde_json::to_string(&value).expect("serialize valid v2 fixture")
    }

    fn valid_v2_with_legacy_lane() -> serde_json::Value {
        let mut value = valid_v2_value();
        value["legacyConfigLanes"] = json!([{
            "captureId": "legacy-capture",
            "moduleId": "legacy.example",
            "moduleSchemaVersion": 1,
            "payloadRoot": "configs/legacy-capture"
        }]);
        value["configModules"] = json!(["legacy.example"]);
        value["restore"] = json!([{
            "type": "copy",
            "source": "configs/legacy-capture/settings.json",
            "target": "~/.example/settings.json",
            "fromModule": "legacy.example",
            "legacyCaptureId": "legacy-capture"
        }]);
        value
    }

    fn invalid_generation_fallback_v2() -> String {
        let mut value = valid_v2_value();
        value["restore"] = json!([{
            "type": "copy",
            "source": "./configs/fixture-stable-preferences-installed/settings.json",
            "target": "~/.fixture/settings.json"
        }]);
        serde_json::to_string(&value).expect("serialize invalid fallback fixture")
    }

    fn first_config_capture_mut(
        value: &mut serde_json::Value,
    ) -> &mut serde_json::Map<String, serde_json::Value> {
        value
            .get_mut("configCaptures")
            .and_then(serde_json::Value::as_array_mut)
            .and_then(|captures| captures.first_mut())
            .and_then(serde_json::Value::as_object_mut)
            .expect("first config capture")
    }

    fn first_legacy_lane_mut(
        value: &mut serde_json::Value,
    ) -> &mut serde_json::Map<String, serde_json::Value> {
        value
            .get_mut("legacyConfigLanes")
            .and_then(serde_json::Value::as_array_mut)
            .and_then(|lanes| lanes.first_mut())
            .and_then(serde_json::Value::as_object_mut)
            .expect("first legacy lane")
    }

    struct TestDir(PathBuf);

    impl TestDir {
        fn new(label: &str) -> Self {
            static NEXT_ID: AtomicU64 = AtomicU64::new(0);
            let path = std::env::temp_dir().join(format!(
                "endstate-core-{}-{}-{}",
                label,
                std::process::id(),
                NEXT_ID.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir(&path).expect("create test directory");
            Self(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn directory_names(path: &Path) -> Vec<String> {
        let mut names = fs::read_dir(path)
            .expect("read directory")
            .map(|entry| {
                entry
                    .expect("read entry")
                    .file_name()
                    .to_string_lossy()
                    .into_owned()
            })
            .collect::<Vec<_>>();
        names.sort();
        names
    }

    /// A stored value that is not a full path used to create a folder named after
    /// it in the working directory. Each unique name proves that nothing is made.
    #[test]
    fn a_storage_folder_that_is_not_a_full_path_is_refused_and_creates_nothing() {
        let source = TestDir::new("refused-source");
        let profile = source.path().join("setup.jsonc");
        fs::write(&profile, VALID_V1).expect("write profile");
        let tag = format!("endstate-refused-{}", std::process::id());
        let rejected = [
            format!("C:\\Users\\x\\{tag}\\Endstate"),
            format!("\\\\server\\share\\{tag}"),
            format!("~/{tag}"),
            format!("file:///tmp/{tag}"),
            format!("{tag}-Documents"),
            format!("./{tag}"),
        ];
        for value in &rejected {
            assert!(
                require_full_folder_path(Path::new(value)).is_err(),
                "{value}"
            );
            assert!(ensure_dir(value).is_err(), "{value}");
            assert!(
                import_profile_text(VALID_V1, "setup.jsonc", value).is_err(),
                "{value}"
            );
            assert!(
                import_profile(profile.to_str().expect("profile path"), value).is_err(),
                "{value}"
            );
            let dest = format!("{value}/setup.jsonc");
            assert!(
                copy_file(profile.to_str().expect("profile path"), &dest).is_err(),
                "{value}"
            );
            assert!(
                crate::storage::save_profile(&dest, VALID_V1, None, true).is_err(),
                "{value}"
            );
            assert!(!Path::new(value).exists(), "{value} was created");
        }
        assert!(!Path::new(&format!("{tag}-Documents")).exists());
    }

    /// The storage field shows the text of `ensure_dir`, so it must be the text every command gives.
    #[test]
    fn the_storage_field_gets_the_same_answer_as_the_commands_that_take_the_folder() {
        for typed in [
            "Documents",
            "~/Setups",
            "file:///tmp/x",
            " /tmp/x",
            "C:\\Users\\x",
        ] {
            let problem = require_full_folder_path(Path::new(typed))
                .err()
                .unwrap_or_else(|| panic!("{typed:?} accepted"));
            assert!(problem.contains("isn't a full folder path"), "{problem}");
            assert_eq!(ensure_dir(typed).err(), Some(problem.clone()));
            assert_eq!(prepare_storage_folder(typed), Some(problem));
        }
    }

    /// The field keeps a folder only when the host answers None, and by then the folder exists.
    #[test]
    fn the_field_gets_a_made_folder_or_one_plain_refusal() {
        let root = TestDir::new("prepare-folder");
        let made = root.path().join("Setups").join("deep");
        assert_eq!(prepare_storage_folder(made.to_str().expect("path")), None);
        assert!(made.is_dir());
        let file = root.path().join("setup.endstate");
        fs::write(&file, "x").expect("write file");
        let refusal = prepare_storage_folder(file.to_str().expect("path")).expect("refused");
        assert!(refusal.contains("a file, not a folder"), "{refusal}");
    }

    /// The import toast shows this text as it is, so it names the problem and not the engine's code.
    #[test]
    fn an_import_that_fails_validation_is_refused_without_the_engine_code() {
        let root = TestDir::new("refused-import");
        let dir = root.path().to_str().expect("folder path");
        for (content, expected) in [
            ("{", "isn't valid JSON"),
            (r#"{"version":9,"apps":[]}"#, "version"),
            (r#"{"apps":[]}"#, "no setup version"),
            (r#"{"version":1}"#, "no apps"),
        ] {
            let refusal = import_profile_text(content, "setup.jsonc", dir).expect_err(content);
            assert!(refusal.contains(expected), "{content}: {refusal}");
            // An engine code is an upper-case word that holds an underscore, such as PARSE_ERROR.
            assert!(
                !refusal
                    .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
                    .any(|word| word.contains('_') && word == word.to_ascii_uppercase()),
                "{refusal}"
            );
        }
    }

    /// The import toast and the skipped-setup note show each message as it is, so the validator
    /// words it for a person: no engine code, no parser detail and no path.
    #[test]
    fn the_validator_words_each_file_problem_as_one_plain_line() {
        let root = TestDir::new("plain-messages");
        let unreadable = root.path().join("unreadable.jsonc");
        fs::write(&unreadable, [0xff, 0xfe, 0x00]).expect("write bytes");
        let broken = root.path().join("broken.jsonc");
        fs::write(&broken, "{").expect("write file");
        let by_path = |path: &Path| {
            validate_profile(path.to_str().expect("path"))
                .expect("validation answers")
                .errors
        };
        let by_object = |value: serde_json::Value| validate_profile_object(&value).errors;
        let mut v2_capture_without_hash = valid_v2_value();
        v2_capture_without_hash["configCaptures"][0]["captureModule"]["contentHash"] = json!("x");
        let mut v2_unused_lane = valid_v2_with_legacy_lane();
        v2_unused_lane["restore"] = json!([]);
        let mut v1_with_captures: serde_json::Value =
            serde_json::from_str(VALID_V1).expect("parse valid v1");
        v1_with_captures["configCaptures"] = valid_v2_value()["configCaptures"].clone();
        let mut v1_with_lane_attribution: serde_json::Value =
            serde_json::from_str(VALID_V1).expect("parse valid v1");
        v1_with_lane_attribution["restore"] = json!([{"legacyCaptureId": "legacy-capture"}]);
        let found = [
            by_path(&root.path().join("gone.jsonc")),
            by_path(root.path()),
            by_path(&unreadable),
            by_path(&broken),
            by_object(json!([])),
            by_object(json!({"apps": []})),
            by_object(json!({"version": "1", "apps": []})),
            by_object(json!({"version": 9, "apps": []})),
            by_object(json!({"version": 1})),
            by_object(json!({"version": 1, "apps": {}})),
            by_object(json!({"version": 1, "apps": [{}]})),
            by_object(json!({"version": 2, "apps": []})),
            by_object(v2_capture_without_hash),
            by_object(v2_unused_lane),
            by_object(v1_with_captures),
            by_object(v1_with_lane_attribution),
        ];
        for errors in found {
            let message = &errors.first().expect("one error").message;
            assert_plain_line(message);
        }
    }

    /// The field and the toast show a refusal as it is, so it is one sentence for a person: no code,
    /// no field path, no quoted value and no leftover technical word.
    fn assert_plain_line(message: &str) {
        let quoted = message.contains('"') || message.contains('`');
        let field_path = message.contains(['[', ']', '{', '}'])
            || message
                .as_bytes()
                .windows(2)
                .any(|pair| pair[0] == b'.' && pair[1].is_ascii_alphanumeric());
        let code_prefix = message.split_once(':').is_some_and(|(head, _)| {
            !head.is_empty() && head.chars().all(|c| c.is_ascii_uppercase() || c == '_')
        });
        let camel_case_word = message
            .as_bytes()
            .windows(2)
            .any(|pair| pair[0].is_ascii_lowercase() && pair[1].is_ascii_uppercase());
        assert!(
            !message.is_empty() && !message.contains('\n') && message.ends_with('.'),
            "not one sentence: {message:?}"
        );
        assert!(!quoted, "quotes a value: {message:?}");
        assert!(!field_path, "names a field path: {message:?}");
        assert!(!code_prefix, "starts with a code: {message:?}");
        assert!(!camel_case_word, "names a field: {message:?}");
    }

    #[test]
    fn base64_bytes_are_written_into_new_folders_and_bad_input_writes_nothing() {
        let root = TestDir::new("write-base64");
        let target = root.path().join("keys").join("recovery.pdf");
        let target = target.to_str().expect("file path");
        write_file_base64(
            target,
            &STANDARD.encode([0x25, 0x50, 0x44, 0x46, 0x00, 0xff]),
        )
        .expect("write bytes");
        assert_eq!(
            fs::read(target).expect("read back"),
            [0x25, 0x50, 0x44, 0x46, 0x00, 0xff]
        );

        let refused = root.path().join("refused.pdf");
        let refused = refused.to_str().expect("file path");
        assert!(write_file_base64(refused, "not base64 !").is_err());
        assert!(!Path::new(refused).exists());
    }

    #[test]
    fn a_full_path_on_this_computer_is_accepted_and_created() {
        let root = TestDir::new("accepted-folder");
        let nested = root.path().join("Setups").join("deep");
        let nested = nested.to_str().expect("folder path");
        assert!(require_full_folder_path(Path::new(nested)).is_ok());
        ensure_dir(nested).expect("create folder");
        assert!(Path::new(nested).is_dir());
        // A second call finds the folder and leaves it alone.
        ensure_dir(nested).expect("existing folder");
    }

    /// An app bundle is a folder that the system launches, and a control character cannot be
    /// typed into a folder name. The open commands refuse both, so the storage field must too.
    #[test]
    fn a_folder_named_like_an_app_bundle_or_holding_a_control_character_is_refused() {
        let root = TestDir::new("refused-names");
        let base = root.path().to_str().expect("folder path");
        for refused in [
            format!("{base}/Editor.app"),
            format!("{base}/Editor.APP"),
            format!("{base}/Setups\nnext"),
            format!("{base}/Setups\u{7}"),
        ] {
            assert!(
                require_full_folder_path(Path::new(&refused)).is_err(),
                "{refused:?}"
            );
            assert!(ensure_dir(&refused).is_err(), "{refused:?}");
            assert!(!Path::new(&refused).exists(), "{refused:?} was created");
        }
        // The same rule keeps `is_openable_folder` and the field in step.
        assert!(require_full_folder_path(Path::new(&format!("{base}/Applications"))).is_ok());
    }

    /// The field shows these lines as they are, so none of them may carry the OS error text.
    #[test]
    fn a_path_that_is_a_file_or_sits_under_a_file_is_refused_in_plain_words() {
        let root = TestDir::new("file-not-folder");
        let file = root.path().join("setup.endstate");
        fs::write(&file, "x").expect("write file");
        let under_file = file.join("nested");
        for refused in [file.clone(), under_file.clone()] {
            let problem = ensure_dir(refused.to_str().expect("path")).expect_err("refused");
            assert!(!problem.contains("os error"), "{problem}");
            assert!(!problem.contains("Failed to"), "{problem}");
            assert!(problem.ends_with('.'), "{problem}");
        }
        assert!(file.is_file(), "the file was left alone");
        assert!(!under_file.exists());
    }

    /// A folder that cannot be made says so, not that it "doesn't exist" (the old line for
    /// a path under `/proc`), and a folder that exists but takes no files is refused too.
    /// `/proc` refuses new entries for every user, root included, so the test needs no
    /// permission tricks.
    #[cfg(target_os = "linux")]
    #[test]
    fn a_folder_that_cannot_be_made_or_written_is_refused_in_plain_words() {
        let made = ensure_dir("/proc/endstate-qa-x").expect_err("refused");
        assert!(made.contains("can't create that folder there"), "{made}");
        assert!(!made.contains("doesn't exist"), "{made}");
        let written = ensure_dir("/proc").expect_err("refused");
        assert!(written.contains("write to that folder"), "{written}");
        for problem in [&made, &written] {
            assert!(!problem.contains("os error"), "{problem}");
        }
    }

    #[test]
    fn the_write_check_leaves_nothing_behind_in_the_folder() {
        let root = TestDir::new("write-check");
        ensure_dir(root.path().to_str().expect("folder path")).expect("writable");
        assert_eq!(fs::read_dir(root.path()).expect("read folder").count(), 0);
    }

    #[test]
    fn a_save_with_choices_is_read_by_its_form() {
        let with = |form: serde_json::Value, base: &str| {
            let mut save: serde_json::Value = serde_json::from_str(base).expect("setup");
            save["version"] = json!(3);
            save["form"] = form;
            save["leftOut"] = json!([{ "source": "winget", "ref": "Example.Tool" }]);
            validate_profile_object(&save)
        };
        for (form, base) in [(1, VALID_V1), (2, VALID_V2)] {
            let result = with(json!(form), base);
            assert!(result.valid, "form {form}: {:?}", result.errors);
            assert_eq!(result.summary.expect("summary").version, form);
        }
        // The form binds the rest of the file as the version of the same number does.
        assert_eq!(
            with(json!(2), INCOMPLETE_V2).errors[0].code,
            "INVALID_CONFIG_CAPTURE"
        );
        assert_eq!(
            with(json!(1), VALID_V2).errors[0].code,
            "CONFIG_CAPTURES_REQUIRE_V2"
        );
        for form in [json!(null), json!(0), json!(3), json!(1.5), json!("1")] {
            let result = with(form.clone(), VALID_V1);
            assert!(!result.valid, "form {form}");
            assert_eq!(result.errors[0].code, "UNSUPPORTED_VERSION");
            assert_eq!(result.errors[0].message, UNSUPPORTED_VERSION_LINE);
        }
        let bare = validate_profile_object(&json!({"version": 3, "apps": []}));
        assert_eq!(bare.errors[0].code, "UNSUPPORTED_VERSION");
        let newer = validate_profile_object(&json!({"version": 4, "form": 1, "apps": []}));
        assert_eq!(newer.errors[0].message, NEWER_VERSION_LINE);
        assert_plain_line(NEWER_VERSION_LINE);
        assert_plain_line(UNSUPPORTED_VERSION_LINE);
    }

    #[test]
    fn accepts_exact_integer_profile_versions_v1_and_v2() {
        for (version, value) in [
            (1, json!({"version": 1, "apps": []})),
            (2, valid_v2_value()),
        ] {
            let result = validate_profile_object(&value);

            assert!(result.valid, "version {version}: {:?}", result.errors);
            assert_eq!(result.summary.expect("summary").version, version);
        }
    }

    /// The shape that a Linux save gives for a setting of the desktop itself.
    fn desktop_capture() -> serde_json::Value {
        let mut value = valid_v2_value();
        let capture = first_config_capture_mut(&mut value);
        capture.insert("moduleId".to_string(), json!("desktop.example-clock"));
        capture.insert("sourcePlatform".to_string(), json!("linux"));
        capture.insert(
            "sourceInstance".to_string(),
            json!({
                "id": format!("instance-{}", "a".repeat(64)),
                "detectorId": "session",
                "rawVersion": "50.1",
                "normalizedVersion": "50.1",
                "evidence": { "type": "desktop", "backend": "gsettings", "platform": "linux" }
            }),
        );
        capture["captureModule"]["schemaVersion"] = json!(3);
        capture["captureModule"]["snapshotPath"] =
            json!("provenance/modules/desktop.example-clock.json");
        value
    }

    #[test]
    fn accepts_the_captures_that_the_engine_writes_with_module_schema_3() {
        for backend in ["gsettings", "kconfig"] {
            let mut value = desktop_capture();
            first_config_capture_mut(&mut value)["sourceInstance"]["evidence"]["backend"] =
                json!(backend);
            let result = validate_profile_object(&value);
            assert!(result.valid, "{backend}: {:?}", result.errors);
        }
        for platform in ["windows", "linux", "darwin"] {
            let mut value = valid_v2_value();
            let capture = first_config_capture_mut(&mut value);
            capture.insert("sourcePlatform".to_string(), json!(platform));
            capture["sourceInstance"]["evidence"] = json!({ "type": "path", "platform": platform });
            capture["captureModule"]["schemaVersion"] = json!(3);
            let result = validate_profile_object(&value);
            assert!(result.valid, "{platform}: {:?}", result.errors);
        }
    }

    #[test]
    fn rejects_schema_3_captures_that_the_engine_refuses() {
        type Mutation = fn(&mut serde_json::Map<String, serde_json::Value>);
        let cases: Vec<(&str, Mutation)> = vec![
            ("no source platform", |capture| {
                capture.remove("sourcePlatform");
            }),
            ("unknown source platform", |capture| {
                capture.insert("sourcePlatform".to_string(), json!("plan9"));
                capture["sourceInstance"]["evidence"] = json!({ "type": "path" });
            }),
            ("desktop of another platform", |capture| {
                capture.insert("sourcePlatform".to_string(), json!("windows"));
                capture["sourceInstance"]["evidence"]["platform"] = json!("windows");
            }),
            ("evidence of another platform", |capture| {
                capture["sourceInstance"]["evidence"] =
                    json!({ "type": "path", "platform": "windows" });
            }),
            ("unknown desktop backend", |capture| {
                capture["sourceInstance"]["evidence"]["backend"] = json!("registry");
            }),
            ("desktop evidence with a package", |capture| {
                capture["sourceInstance"]["evidence"]["ref"] = json!("Example.App");
            }),
            ("desktop evidence with schema 2", |capture| {
                capture["captureModule"]["schemaVersion"] = json!(2);
                capture.remove("sourcePlatform");
            }),
            ("source platform with schema 2", |capture| {
                capture["sourceInstance"]["evidence"] = json!({ "type": "path" });
                capture["captureModule"]["schemaVersion"] = json!(2);
            }),
            ("schema 4", |capture| {
                capture["captureModule"]["schemaVersion"] = json!(4);
            }),
        ];
        for (label, mutate) in cases {
            let mut value = desktop_capture();
            mutate(first_config_capture_mut(&mut value));
            assert!(
                !validate_profile_object(&value).valid,
                "{label} was accepted"
            );
        }
    }

    #[test]
    fn rejects_structurally_invalid_v2_config_captures() {
        type Mutation = fn(&mut serde_json::Value);
        let cases: Vec<(&str, Mutation)> = vec![
            ("missing config captures", |value| {
                value
                    .as_object_mut()
                    .expect("manifest object")
                    .remove("configCaptures");
            }),
            ("empty config captures", |value| {
                value["configCaptures"] = json!([]);
            }),
            ("capture id wrong type", |value| {
                first_config_capture_mut(value).insert("captureId".to_string(), json!(7));
            }),
            ("unstable capture id", |value| {
                first_config_capture_mut(value).insert("captureId".to_string(), json!("Capture-A"));
            }),
            ("unstable module id", |value| {
                first_config_capture_mut(value)
                    .insert("moduleId".to_string(), json!("Apps.Example"));
            }),
            ("unstable config set id", |value| {
                first_config_capture_mut(value)
                    .insert("configSetId".to_string(), json!("Preferences"));
            }),
            ("unstable source instance id", |value| {
                first_config_capture_mut(value)["sourceInstance"]["id"] =
                    json!("Installed Instance");
            }),
            ("unstable detector id", |value| {
                first_config_capture_mut(value)["sourceInstance"]["detectorId"] =
                    json!("Installed Package");
            }),
            ("missing source evidence", |value| {
                first_config_capture_mut(value)["sourceInstance"]
                    .as_object_mut()
                    .expect("source object")
                    .remove("evidence");
            }),
            ("raw version wrong type", |value| {
                first_config_capture_mut(value)["sourceInstance"]["rawVersion"] = json!(1.4);
            }),
            ("normalized version mismatch", |value| {
                first_config_capture_mut(value)["sourceInstance"]["normalizedVersion"] =
                    json!("1.4.0");
            }),
            ("irregular raw version has normalized value", |value| {
                let source = first_config_capture_mut(value)["sourceInstance"]
                    .as_object_mut()
                    .expect("source object");
                source.insert("rawVersion".to_string(), json!("release-1.4"));
                source.insert("normalizedVersion".to_string(), json!("1.4"));
            }),
            ("unsupported evidence", |value| {
                first_config_capture_mut(value)["sourceInstance"]["evidence"]["type"] =
                    json!("registry");
            }),
            ("package evidence missing backend", |value| {
                first_config_capture_mut(value)["sourceInstance"]["evidence"]
                    .as_object_mut()
                    .expect("evidence object")
                    .remove("backend");
            }),
            ("unstable generation id", |value| {
                first_config_capture_mut(value).insert("sourceGeneration".to_string(), json!("G1"));
            }),
            ("uppercase generation fingerprint", |value| {
                first_config_capture_mut(value).insert(
                    "sourceGenerationFingerprint".to_string(),
                    json!("A".repeat(64)),
                );
            }),
            ("wrong capture module schema", |value| {
                first_config_capture_mut(value)["captureModule"]["schemaVersion"] = json!(1);
            }),
            ("short capture module hash", |value| {
                first_config_capture_mut(value)["captureModule"]["contentHash"] = json!("abc");
            }),
            ("snapshot outside provenance modules", |value| {
                first_config_capture_mut(value)["captureModule"]["snapshotPath"] =
                    json!("provenance/apps.fixture-stable.json");
            }),
            ("snapshot path is not portable", |value| {
                first_config_capture_mut(value)["captureModule"]["snapshotPath"] =
                    json!(r"provenance\modules\apps.fixture-stable.json");
            }),
            // NOT "any root other than configs/<captureId>" — the directory name
            // is decoupled from the identity since engine #188. What stays
            // enforced is the shape: exactly one directory under configs/.
            ("payload root outside configs", |value| {
                first_config_capture_mut(value)["payloadRoot"] = json!("payloads/fixture-stable");
            }),
            ("nested payload root", |value| {
                first_config_capture_mut(value)["payloadRoot"] =
                    json!("configs/fixture-stable/nested");
            }),
            ("traversing payload root", |value| {
                first_config_capture_mut(value)["payloadRoot"] =
                    json!("configs/fixture-stable-preferences-installed/../other");
            }),
            ("payload manifest wrong type", |value| {
                first_config_capture_mut(value)["payloadManifest"] = json!({});
            }),
            ("absolute payload entry", |value| {
                first_config_capture_mut(value)["payloadManifest"][0]["relativePath"] =
                    json!("/settings.json");
            }),
            ("negative payload size", |value| {
                first_config_capture_mut(value)["payloadManifest"][0]["size"] = json!(-1);
            }),
            ("fractional payload size", |value| {
                first_config_capture_mut(value)["payloadManifest"][0]["size"] = json!(1.5);
            }),
            ("uppercase payload hash", |value| {
                first_config_capture_mut(value)["payloadManifest"][0]["sha256"] =
                    json!("C".repeat(64));
            }),
            ("unsorted payload entries", |value| {
                let entries = first_config_capture_mut(value)["payloadManifest"]
                    .as_array_mut()
                    .expect("payload manifest");
                let mut second = entries[0].clone();
                second["relativePath"] = json!("a.json");
                entries.push(second);
            }),
            ("duplicate payload entries", |value| {
                let entries = first_config_capture_mut(value)["payloadManifest"]
                    .as_array_mut()
                    .expect("payload manifest");
                entries.push(entries[0].clone());
            }),
            ("duplicate capture ids", |value| {
                let captures = value["configCaptures"]
                    .as_array_mut()
                    .expect("config captures");
                captures.push(captures[0].clone());
            }),
        ];

        for (label, mutate) in cases {
            let mut value = valid_v2_value();
            mutate(&mut value);

            let result = validate_profile_object(&value);

            assert!(!result.valid, "{label} was accepted");
            assert_eq!(result.errors.len(), 1, "{label}: {:?}", result.errors);
            assert_eq!(result.errors[0].code, "INVALID_CONFIG_CAPTURE", "{label}");
        }
    }

    #[test]
    fn dispatches_v1_away_from_v2_only_config_fields() {
        type Mutation = fn(&mut serde_json::Value);
        let cases: Vec<(&str, &str, Mutation)> = vec![
            (
                "nonempty config captures",
                "CONFIG_CAPTURES_REQUIRE_V2",
                |value| {
                    value["configCaptures"] = valid_v2_value()["configCaptures"].clone();
                },
            ),
            (
                "nonempty legacy config lanes",
                "INVALID_CONFIG_CAPTURE",
                |value| {
                    value["legacyConfigLanes"] = json!([{
                        "captureId": "legacy-capture",
                        "moduleId": "legacy.example",
                        "moduleSchemaVersion": 1,
                        "payloadRoot": "configs/legacy-capture"
                    }]);
                },
            ),
            (
                "restore legacy capture attribution",
                "INVALID_CONFIG_CAPTURE",
                |value| {
                    value["restore"] = json!([{
                        "type": "copy",
                        "source": "configs/legacy-capture/settings.json",
                        "target": "~/.example/settings.json",
                        "legacyCaptureId": "legacy-capture"
                    }]);
                },
            ),
            (
                "restore module attribution wrong type",
                "INVALID_CONFIG_CAPTURE",
                |value| {
                    value["restore"] = json!([{
                        "type": "copy",
                        "source": "configs/legacy-capture/settings.json",
                        "target": "~/.example/settings.json",
                        "fromModule": 7
                    }]);
                },
            ),
        ];

        for (label, expected_code, mutate) in cases {
            let mut value = serde_json::from_str(VALID_V1).expect("parse valid v1");
            mutate(&mut value);

            let result = validate_profile_object(&value);

            assert!(!result.valid, "{label} was accepted");
            assert_eq!(result.errors.len(), 1, "{label}: {:?}", result.errors);
            assert_eq!(result.errors[0].code, expected_code, "{label}");
        }
    }

    #[test]
    fn accepts_v1_restore_module_attribution() {
        let mut value: serde_json::Value = serde_json::from_str(VALID_V1).expect("parse valid v1");
        value["restore"] = json!([{
            "type": "copy",
            "source": "configs/legacy-capture/settings.json",
            "target": "~/.example/settings.json",
            "fromModule": "legacy.example"
        }]);

        let result = validate_profile_object(&value);

        assert!(
            result.valid,
            "valid v1 restore was rejected: {:?}",
            result.errors
        );
    }

    #[test]
    fn rejects_invalid_v2_legacy_isolation_and_attribution() {
        type Mutation = fn(&mut serde_json::Value);
        let cases: Vec<(&str, Mutation)> = vec![
            ("null legacy lanes", |value| {
                value["legacyConfigLanes"] = serde_json::Value::Null;
            }),
            ("malformed legacy lanes", |value| {
                value["legacyConfigLanes"] = json!({});
            }),
            ("malformed legacy lane entry", |value| {
                value["legacyConfigLanes"] = json!(["legacy-capture"]);
            }),
            ("missing legacy lane field", |value| {
                first_legacy_lane_mut(value).remove("payloadRoot");
            }),
            ("legacy capture id wrong type", |value| {
                first_legacy_lane_mut(value).insert("captureId".to_string(), json!(7));
            }),
            ("unstable legacy capture id", |value| {
                first_legacy_lane_mut(value)
                    .insert("captureId".to_string(), json!("Legacy Capture"));
            }),
            ("unstable legacy module id", |value| {
                first_legacy_lane_mut(value)
                    .insert("moduleId".to_string(), json!("Legacy Example"));
            }),
            ("wrong legacy module schema", |value| {
                first_legacy_lane_mut(value).insert("moduleSchemaVersion".to_string(), json!(2));
            }),
            ("nested legacy payload root", |value| {
                first_legacy_lane_mut(value).insert(
                    "payloadRoot".to_string(),
                    json!("configs/legacy-capture/nested"),
                );
            }),
            ("legacy payload root outside configs", |value| {
                first_legacy_lane_mut(value)
                    .insert("payloadRoot".to_string(), json!("payloads/legacy-capture"));
            }),
            ("nonportable legacy payload root", |value| {
                first_legacy_lane_mut(value).insert(
                    "payloadRoot".to_string(),
                    json!("configs/legacy-capture/../other"),
                );
            }),
            ("duplicate capture id across lane types", |value| {
                let capture_id = value["configCaptures"][0]["captureId"].clone();
                let lane = first_legacy_lane_mut(value);
                lane.insert("captureId".to_string(), capture_id.clone());
                lane.insert(
                    "payloadRoot".to_string(),
                    json!(format!(
                        "configs/{}",
                        capture_id.as_str().expect("capture id")
                    )),
                );
            }),
            ("duplicate legacy module id", |value| {
                let lanes = value["legacyConfigLanes"]
                    .as_array_mut()
                    .expect("legacy lanes");
                let mut second = lanes[0].clone();
                second["captureId"] = json!("legacy-other");
                second["payloadRoot"] = json!("configs/legacy-other");
                lanes.push(second);
            }),
            ("module has generation and legacy lanes", |value| {
                first_legacy_lane_mut(value)
                    .insert("moduleId".to_string(), json!("apps.fixture-stable"));
                value["configModules"] = json!(["apps.fixture-stable"]);
            }),
            ("null config modules", |value| {
                value["configModules"] = serde_json::Value::Null;
            }),
            ("malformed config modules", |value| {
                value["configModules"] = json!({});
            }),
            ("malformed listed module", |value| {
                value["configModules"] = json!([7]);
            }),
            ("unstable listed module", |value| {
                value["configModules"] = json!(["Legacy Example"]);
            }),
            ("duplicate listed module", |value| {
                value["configModules"] = json!(["legacy.example", "legacy.example"]);
            }),
            ("missing listed legacy module", |value| {
                value["configModules"] = json!([]);
            }),
            ("extraneous listed module", |value| {
                value["configModules"] = json!(["legacy.example", "legacy.other"]);
            }),
            ("null restore", |value| {
                value["restore"] = serde_json::Value::Null;
            }),
            ("malformed restore", |value| {
                value["restore"] = json!({});
            }),
            ("malformed restore entry", |value| {
                value["restore"] = json!(["copy"]);
            }),
            ("malformed restore attribution", |value| {
                value["restore"][0]["legacyCaptureId"] = json!(7);
            }),
            ("ordinary restore overlaps generation payload", |value| {
                value["restore"] = json!([{
                    "type": "copy",
                    "source": "./CONFIGS/FIXTURE-STABLE-PREFERENCES-INSTALLED/settings.json",
                    "target": "~/.fixture/settings.json"
                }]);
            }),
            ("attributed restore missing capture id", |value| {
                value["restore"][0]
                    .as_object_mut()
                    .expect("restore object")
                    .remove("legacyCaptureId");
            }),
            ("attributed restore unknown capture id", |value| {
                value["restore"][0]["legacyCaptureId"] = json!("legacy-other");
            }),
            ("attributed restore module mismatch", |value| {
                value["restore"][0]["fromModule"] = json!("legacy.other");
            }),
            ("attributed restore escapes lane root", |value| {
                value["restore"][0]["source"] = json!("configs/other/settings.json");
            }),
            ("legacy lane is unused", |value| {
                value["restore"] = json!([]);
            }),
        ];

        for (label, mutate) in cases {
            let mut value = valid_v2_with_legacy_lane();
            mutate(&mut value);

            let result = validate_profile_object(&value);

            assert!(!result.valid, "{label} was accepted");
            assert_eq!(result.errors.len(), 1, "{label}: {:?}", result.errors);
            assert_eq!(result.errors[0].code, "INVALID_CONFIG_CAPTURE", "{label}");
        }
    }

    #[test]
    fn accepts_v2_with_an_attributed_legacy_lane() {
        let result = validate_profile_object(&valid_v2_with_legacy_lane());

        assert!(result.valid, "{:?}", result.errors);
    }

    #[test]
    fn v2_gui_import_boundary_requires_top_level_capture_provenance() {
        let value = json!({
            "version": 2,
            "apps": [],
            "includes": ["capture-provenance.jsonc"]
        });

        let result = validate_profile_object(&value);

        assert!(!result.valid);
        assert_eq!(result.errors.len(), 1);
        assert_eq!(result.errors[0].code, "INVALID_CONFIG_CAPTURE");
    }

    #[test]
    fn rejects_unknown_future_profile_version() {
        let result = validate_profile_object(&json!({
            "version": 3,
            "name": "future",
            "apps": []
        }));

        assert!(!result.valid);
        assert_eq!(result.errors[0].code, "UNSUPPORTED_VERSION");
    }

    #[test]
    fn rejects_fractional_profile_version_as_unsupported() {
        let result = validate_profile_object(&json!({
            "version": 2.5,
            "name": "invalid",
            "apps": []
        }));

        assert!(!result.valid);
        assert_eq!(result.errors[0].code, "UNSUPPORTED_VERSION");
    }

    #[test]
    fn rejects_non_numeric_profile_version_as_invalid_type() {
        let result = validate_profile_object(&json!({
            "version": "2",
            "name": "invalid",
            "apps": []
        }));

        assert!(!result.valid);
        assert_eq!(result.errors[0].code, "INVALID_VERSION_TYPE");
    }

    #[test]
    fn rejects_null_apps_as_invalid_type() {
        let result = validate_profile_object(&json!({
            "version": 1,
            "name": "invalid",
            "apps": null
        }));

        assert!(!result.valid);
        assert_eq!(result.errors[0].code, "INVALID_APPS_TYPE");
    }

    #[test]
    fn invalid_bare_manifest_does_not_overwrite_existing_profile() {
        let temp = TestDir::new("invalid-bare");
        let profiles = temp.path().join("profiles");
        let sources = temp.path().join("sources");
        fs::create_dir(&profiles).expect("create profiles");
        fs::create_dir(&sources).expect("create sources");
        fs::write(profiles.join("profile.jsonc"), VALID_V1).expect("write existing");
        let source = sources.join("profile.jsonc");
        fs::write(&source, r#"{"version":2.5,"apps":[]}"#).expect("write source");

        import_profile(
            source.to_str().expect("source path"),
            profiles.to_str().expect("profiles path"),
        )
        .expect_err("invalid import must fail");

        assert_eq!(
            fs::read_to_string(profiles.join("profile.jsonc")).unwrap(),
            VALID_V1
        );
        assert_eq!(directory_names(&profiles), vec!["profile.jsonc"]);
    }

    #[test]
    fn incomplete_v2_bare_import_is_not_committed_or_discoverable() {
        let temp = TestDir::new("incomplete-v2-bare");
        let profiles = temp.path().join("profiles");
        fs::create_dir(&profiles).expect("create profiles");

        let error = import_profile_text(
            INCOMPLETE_V2,
            "incomplete.jsonc",
            profiles.to_str().expect("profiles path"),
        )
        .expect_err("incomplete v2 bare import must fail");

        assert_plain_line(&error);
        assert!(!error.contains("INVALID_CONFIG_CAPTURE"), "{error}");
        assert!(directory_names(&profiles).is_empty());
        assert!(
            list_manifest_files(profiles.to_str().expect("profiles path"))
                .expect("discover manifests")
                .is_empty()
        );
    }

    #[test]
    fn generation_payload_fallback_bare_is_not_committed_or_discoverable() {
        let temp = TestDir::new("generation-fallback-bare");
        let profiles = temp.path().join("profiles");
        let manifest = invalid_generation_fallback_v2();
        fs::create_dir(&profiles).expect("create profiles");

        let error = import_profile_text(
            &manifest,
            "fallback.jsonc",
            profiles.to_str().expect("profiles path"),
        )
        .expect_err("generation payload fallback bare import must fail");

        assert_plain_line(&error);
        assert!(!error.contains("INVALID_CONFIG_CAPTURE"), "{error}");
        assert!(directory_names(&profiles).is_empty());
        assert!(
            list_manifest_files(profiles.to_str().expect("profiles path"))
                .expect("discover manifests")
                .is_empty()
        );
    }

    #[test]
    fn valid_bare_import_uses_collision_free_manifest_path() {
        let temp = TestDir::new("valid-bare");
        let profiles = temp.path().join("profiles");
        let sources = temp.path().join("sources");
        fs::create_dir(&profiles).expect("create profiles");
        fs::create_dir(&sources).expect("create sources");
        fs::write(profiles.join("profile.jsonc"), VALID_V1).expect("write existing");
        let source = sources.join("profile.jsonc");
        fs::write(&source, VALID_V2).expect("write source");

        let committed = import_profile(
            source.to_str().expect("source path"),
            profiles.to_str().expect("profiles path"),
        )
        .expect("import valid manifest");

        assert_eq!(PathBuf::from(&committed), profiles.join("profile_1.jsonc"));
        assert_eq!(
            fs::read_to_string(profiles.join("profile.jsonc")).unwrap(),
            VALID_V1
        );
        assert_eq!(fs::read_to_string(&committed).unwrap(), VALID_V2);
        assert_eq!(
            directory_names(&profiles),
            vec!["profile.jsonc", "profile_1.jsonc"]
        );
    }

    #[test]
    fn concurrent_bare_imports_commit_without_clobbering() {
        const IMPORTS: usize = 24;
        let temp = TestDir::new("concurrent-bare");
        let profiles = Arc::new(temp.path().join("profiles"));
        let barrier = Arc::new(Barrier::new(IMPORTS));
        let mut handles = Vec::new();

        for index in 0..IMPORTS {
            let profiles = Arc::clone(&profiles);
            let barrier = Arc::clone(&barrier);
            handles.push(std::thread::spawn(move || {
                let content = valid_v2_with_name(&format!("concurrent-{index}"));
                barrier.wait();
                import_profile_text(
                    &content,
                    "profile.jsonc",
                    profiles.to_str().expect("profiles path"),
                )
            }));
        }

        let committed = handles
            .into_iter()
            .map(|handle| {
                handle
                    .join()
                    .expect("join importer")
                    .expect("commit import")
            })
            .collect::<HashSet<_>>();

        assert_eq!(committed.len(), IMPORTS);
        assert_eq!(directory_names(&profiles).len(), IMPORTS);
        assert!(committed.iter().all(|path| Path::new(path).is_file()));

        let surviving_names = committed
            .iter()
            .map(|path| {
                let content = fs::read_to_string(path).expect("read committed manifest");
                serde_json::from_str::<serde_json::Value>(&content)
                    .expect("parse committed manifest")
                    .get("name")
                    .and_then(serde_json::Value::as_str)
                    .expect("manifest name")
                    .to_string()
            })
            .collect::<HashSet<_>>();
        let expected_names = (0..IMPORTS)
            .map(|index| format!("concurrent-{index}"))
            .collect::<HashSet<_>>();
        assert_eq!(surviving_names, expected_names);
    }

    #[cfg(unix)]
    #[test]
    fn dangling_bare_target_is_preserved_and_import_uses_next_suffix() {
        use std::os::unix::fs::symlink;

        let temp = TestDir::new("dangling-bare");
        let profiles = temp.path().join("profiles");
        fs::create_dir(&profiles).expect("create profiles");
        let dangling = profiles.join("profile.jsonc");
        symlink(temp.path().join("missing-manifest"), &dangling).expect("create dangling symlink");

        let committed = import_profile_text(
            VALID_V2,
            "profile.jsonc",
            profiles.to_str().expect("profiles path"),
        )
        .expect("import beside dangling target");

        assert_eq!(PathBuf::from(committed), profiles.join("profile_1.jsonc"));
        assert!(fs::symlink_metadata(&dangling)
            .expect("dangling target metadata")
            .file_type()
            .is_symlink());
    }

    #[test]
    fn text_import_sanitizes_untrusted_name_to_one_basename() {
        let temp = TestDir::new("text-name");
        let profiles = temp.path().join("profiles");

        let committed = import_profile_text(
            VALID_V2,
            "../nested\\unsafe:name.jsonc",
            profiles.to_str().expect("profiles path"),
        )
        .expect("import text manifest");

        let committed = PathBuf::from(committed);
        assert_eq!(committed.parent().unwrap(), profiles);
        assert_eq!(committed.file_name().unwrap(), "unsafe_name.jsonc");
    }

    /// The bytes of a small save with one setup in it. No code here reads them.
    const A_SAVE: &[u8] = b"\
        PK\x03\x04\x14\x00\x00\x00\x00\x00\x00\x00!\\\x9cZk\x10\"\x00\x00\x00\"\x00\x00\x00\
        \x0e\x00\x00\x00manifest.jsonc{\"version\":1,\"name\":\"x\",\"apps\":[]}PK\x01\x02\
        \x14\x03\x14\x00\x00\x00\x00\x00\x00\x00!\\\x9cZk\x10\"\x00\x00\x00\"\x00\x00\x00\
        \x0e\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\xa4\x01\x00\x00\x00\x00manifest.jso\
        ncPK\x05\x06\x00\x00\x00\x00\x01\x00\x01\x00<\x00\x00\x00N\x00\x00\x00\x00\x00";
    /// Bytes that are no save.
    const OTHER_BYTES: &[u8] = &[0x00, 0xff, 0x13, 0x37, 0x7f, 0x80, 0x0a, 0x0d];
    const A_DAY: Duration = Duration::from_secs(24 * 60 * 60);

    fn text(path: &Path) -> &str {
        path.to_str().expect("path as text")
    }

    fn staged_name(path: &str) -> String {
        let name = Path::new(path).file_name().expect("staged name");
        name.to_str().expect("staged name as text").to_string()
    }

    /// The engine would wait for ever for the content of a pipe.
    #[cfg(unix)]
    #[test]
    fn a_pipe_with_the_name_of_a_save_is_not_listed() {
        let temp = TestDir::new("pipe");
        let pipe = temp.path().join("work.endstate");
        let made = std::process::Command::new("mkfifo").arg(&pipe).status();
        assert!(made.expect("mkfifo").success());
        fs::write(temp.path().join("home.endstate"), A_SAVE).expect("write a save");
        let listed = list_manifest_files(text(temp.path())).expect("list");
        assert_eq!(listed, [text(&temp.path().join("home.endstate"))]);
    }

    #[test]
    fn a_save_file_is_copied_under_a_name_that_no_listing_shows() {
        let temp = TestDir::new("stage-save");
        let profiles = temp.path().join("profiles");
        let source = temp.path().join("Work Laptop.endstate");
        fs::write(&source, A_SAVE).expect("write source");

        let from_path = stage_save_file(text(&source), text(&profiles)).expect("stage a file");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&from_path).expect("copy").permissions().mode();
            assert_eq!(mode & 0o777, 0o600, "the copy is for its owner alone");
        }
        let data = STANDARD.encode(OTHER_BYTES);
        let from_bytes = stage_save_bytes(&data, "OLD.ZIP", text(&profiles)).expect("stage bytes");

        assert_eq!(Path::new(&from_path).parent().unwrap(), profiles);
        assert_eq!(Path::new(&from_bytes).parent().unwrap(), profiles);
        let (first, second) = (staged_name(&from_path), staged_name(&from_bytes));
        assert!(first.starts_with(".endstate-import-") && first.ends_with(".endstate"));
        assert!(second.starts_with(".endstate-import-") && second.ends_with(".zip"));
        assert_ne!(first, second);
        assert_eq!(fs::read(&from_path).unwrap(), A_SAVE);
        assert_eq!(fs::read(&from_bytes).unwrap(), OTHER_BYTES);
        assert_eq!(fs::read(&source).unwrap(), A_SAVE);
        assert!(list_manifest_files(text(&profiles)).unwrap().is_empty());
    }

    #[test]
    fn a_file_with_another_ending_is_not_staged_and_nothing_is_made() {
        let temp = TestDir::new("stage-other");
        let profiles = temp.path().join("profiles");
        for name in ["setup.jsonc", "notes.txt", "endstate", "work.endstate.bak"] {
            let source = temp.path().join(name);
            fs::write(&source, A_SAVE).expect("write source");
            assert!(
                stage_save_file(text(&source), text(&profiles)).is_err(),
                "{name}"
            );
            let data = STANDARD.encode(A_SAVE);
            assert!(
                stage_save_bytes(&data, name, text(&profiles)).is_err(),
                "{name}"
            );
        }
        assert!(stage_save_bytes("not base64 !", "work.endstate", text(&profiles)).is_err());
        let missing = temp.path().join("missing.endstate");
        assert!(stage_save_file(text(&missing), text(&profiles)).is_err());
        assert!(!profiles.exists());
    }

    #[test]
    fn a_kept_save_gets_the_name_of_the_file_and_replaces_nothing() {
        let temp = TestDir::new("keep-save");
        let profiles = temp.path().join("profiles");
        fs::create_dir(&profiles).expect("create profiles");
        fs::write(profiles.join("work.endstate"), OTHER_BYTES).expect("write existing");
        let source = temp.path().join("work.endstate");
        fs::write(&source, A_SAVE).expect("write source");

        let staged = stage_save_file(text(&source), text(&profiles)).expect("stage");
        let kept = keep_staged_save(&staged, "work.endstate", text(&profiles)).expect("keep");

        assert_eq!(PathBuf::from(&kept), profiles.join("work_1.endstate"));
        assert_eq!(fs::read(&kept).unwrap(), A_SAVE);
        assert_eq!(
            fs::read(profiles.join("work.endstate")).unwrap(),
            OTHER_BYTES
        );
        let names = directory_names(&profiles);
        assert_eq!(names, vec!["work.endstate", "work_1.endstate"]);
        // The copy has its name now, so a second keep finds none.
        assert!(keep_staged_save(&staged, "work.endstate", text(&profiles)).is_err());
        assert_eq!(directory_names(&profiles).len(), 2);
    }

    #[test]
    fn keep_and_discard_take_only_a_copy_that_an_import_made_in_this_folder() {
        let temp = TestDir::new("staged-only");
        let profiles = temp.path().join("profiles");
        let elsewhere = temp.path().join("elsewhere");
        fs::create_dir(&profiles).expect("create profiles");
        fs::create_dir(&elsewhere).expect("create elsewhere");
        let others = [
            profiles.join("setup.jsonc"),
            profiles.join("work.endstate"),
            profiles.join(".endstate-import-staging-1-0.jsonc"),
            profiles.join(".endstate-save-1-0.endstate"),
            elsewhere.join(".endstate-import-1-0.endstate"),
            profiles.join("../elsewhere/.endstate-import-1-0.endstate"),
        ];
        for other in &others {
            fs::write(other, OTHER_BYTES).expect("write other file");
        }

        for other in &others {
            let other = text(other);
            let kept = keep_staged_save(other, "new.endstate", text(&profiles));
            assert!(kept.is_err(), "{other}");
            assert!(
                discard_staged_save(other, text(&profiles)).is_err(),
                "{other}"
            );
        }

        assert!(others.iter().all(|other| other.is_file()));
        assert!(!profiles.join("new.endstate").exists());
    }

    #[test]
    fn a_kept_save_stays_in_the_folder_whatever_name_it_is_given() {
        let temp = TestDir::new("keep-name");
        let profiles = temp.path().join("profiles");
        for (given, stored) in [
            ("../../nested\\escaped.zip", "escaped.zip"),
            ("C:\\Users\\someone\\Work.ENDSTATE", "Work.ENDSTATE"),
            ("unsafe:name?.endstate", "unsafe_name_.endstate"),
            (
                ".endstate-import-1-0.endstate",
                "endstate-import-1-0.endstate",
            ),
            (".endstate", "save.endstate"),
            ("CON.endstate", "_CON.endstate"),
        ] {
            let data = STANDARD.encode(A_SAVE);
            let staged = stage_save_bytes(&data, given, text(&profiles)).expect(given);
            let kept = keep_staged_save(&staged, given, text(&profiles)).expect(given);
            assert_eq!(PathBuf::from(kept), profiles.join(stored), "{given}");
        }
        assert_eq!(directory_names(&profiles).len(), 6);
        assert_eq!(directory_names(temp.path()), vec!["profiles"]);
    }

    #[test]
    fn a_name_that_is_no_save_file_keeps_nothing() {
        let temp = TestDir::new("keep-other-name");
        let profiles = temp.path().join("profiles");
        let data = STANDARD.encode(A_SAVE);
        let staged = stage_save_bytes(&data, "work.endstate", text(&profiles)).expect("stage");

        assert!(keep_staged_save(&staged, "work.jsonc", text(&profiles)).is_err());

        assert_eq!(directory_names(&profiles), vec![staged_name(&staged)]);
    }

    #[test]
    fn a_discarded_copy_is_gone_and_a_second_discard_is_no_error() {
        let temp = TestDir::new("discard-save");
        let profiles = temp.path().join("profiles");
        let data = STANDARD.encode(OTHER_BYTES);
        let staged = stage_save_bytes(&data, "x.endstate", text(&profiles)).expect("stage");

        discard_staged_save(&staged, text(&profiles)).expect("discard");
        discard_staged_save(&staged, text(&profiles)).expect("discard again");

        assert!(directory_names(&profiles).is_empty());
    }

    #[test]
    fn copies_older_than_a_day_are_removed_and_everything_else_stays() {
        let temp = TestDir::new("old-copies");
        let profiles = temp.path().join("profiles");
        fs::create_dir(&profiles).expect("create profiles");
        let long_ago = SystemTime::now() - A_DAY - Duration::from_secs(60 * 60);
        let aged = |name: &str| {
            let path = profiles.join(name);
            fs::write(&path, OTHER_BYTES).expect("write file");
            let file = fs::File::options().write(true).open(&path);
            let file = file.expect("open file");
            file.set_modified(long_ago)
                .expect("set the time of the file");
        };
        aged(".endstate-import-1-0.endstate");
        aged(".endstate-import-1-1.ZIP");
        aged(".endstate-import-staging-1-2.jsonc");
        aged(".endstate-save-1-3.endstate");
        aged("work.endstate");
        aged("setup.jsonc");
        fs::write(profiles.join(".endstate-import-2-0.endstate"), A_SAVE).expect("write new");
        #[cfg(unix)]
        {
            let folder = profiles.join(".endstate-import-3-0.zip");
            fs::create_dir(&folder).expect("create folder");
            let opened = fs::File::open(&folder).expect("open folder");
            opened
                .set_modified(long_ago)
                .expect("set the time of the folder");
        }

        remove_old_staged_saves(text(&profiles)).expect("remove old copies");

        let mut left = vec![
            ".endstate-import-2-0.endstate",
            ".endstate-import-staging-1-2.jsonc",
            ".endstate-save-1-3.endstate",
            "setup.jsonc",
            "work.endstate",
        ];
        if cfg!(unix) {
            left.insert(1, ".endstate-import-3-0.zip");
        }
        assert_eq!(directory_names(&profiles), left);
        // A longer wait removes nothing more. A missing folder or one without a full path is left.
        remove_staged_saves_older_than(&profiles, A_DAY * 365);
        assert_eq!(directory_names(&profiles), left);
        remove_old_staged_saves(text(&temp.path().join("missing"))).expect("missing folder");
        assert!(remove_old_staged_saves("profiles").is_err());
    }

    /// A save with the settings of apps runs to several MB. The dev bridge sends it as base64.
    #[test]
    fn a_save_over_three_megabytes_arrives_whole_as_bytes() {
        let temp = TestDir::new("large-save");
        let profiles = temp.path().join("profiles");
        let bytes = (0..3_500_000_u32)
            .map(|index| (index.wrapping_mul(2_654_435_761) >> 24) as u8)
            .collect::<Vec<_>>();

        let data = STANDARD.encode(&bytes);
        let staged = stage_save_bytes(&data, "large.endstate", text(&profiles)).expect("stage");
        let kept = keep_staged_save(&staged, "large.endstate", text(&profiles)).expect("keep");

        assert_eq!(PathBuf::from(&kept), profiles.join("large.endstate"));
        assert!(fs::read(&kept).unwrap() == bytes);
    }

    #[test]
    fn concurrent_imports_of_one_name_keep_every_save() {
        const IMPORTS: usize = 24;
        let temp = TestDir::new("concurrent-save");
        let profiles = Arc::new(temp.path().join("profiles"));
        let barrier = Arc::new(Barrier::new(IMPORTS));
        let mut handles = Vec::new();

        for index in 0..IMPORTS {
            let profiles = Arc::clone(&profiles);
            let barrier = Arc::clone(&barrier);
            handles.push(std::thread::spawn(move || {
                let data = STANDARD.encode(format!("save-{index}"));
                barrier.wait();
                let staged = stage_save_bytes(&data, "work.endstate", text(&profiles))?;
                keep_staged_save(&staged, "work.endstate", text(&profiles))
            }));
        }

        let kept = handles
            .into_iter()
            .map(|handle| handle.join().expect("join").expect("keep save"))
            .collect::<HashSet<_>>();

        assert_eq!(kept.len(), IMPORTS);
        assert_eq!(directory_names(&profiles).len(), IMPORTS);
        let surviving = kept
            .iter()
            .map(|path| fs::read_to_string(path).expect("read kept save"))
            .collect::<HashSet<_>>();
        let expected = (0..IMPORTS)
            .map(|index| format!("save-{index}"))
            .collect::<HashSet<_>>();
        assert_eq!(surviving, expected);
    }

    #[cfg(unix)]
    #[test]
    fn a_name_taken_by_a_link_that_leads_nowhere_is_left_alone() {
        use std::os::unix::fs::symlink;

        let temp = TestDir::new("dangling-save");
        let profiles = temp.path().join("profiles");
        fs::create_dir(&profiles).expect("create profiles");
        let dangling = profiles.join("work.endstate");
        symlink(temp.path().join("missing-save"), &dangling).expect("create dangling symlink");

        let data = STANDARD.encode(A_SAVE);
        let staged = stage_save_bytes(&data, "work.endstate", text(&profiles)).expect("stage");
        let kept = keep_staged_save(&staged, "work.endstate", text(&profiles)).expect("keep");

        assert_eq!(PathBuf::from(kept), profiles.join("work_1.endstate"));
        assert!(fs::symlink_metadata(&dangling)
            .expect("dangling target metadata")
            .file_type()
            .is_symlink());
    }

    /// The names in the setups folder after each step of an import and a delete. The copy has
    /// a new name each time, so it is written as `<copy>`.
    fn steps_of(bytes: &[u8]) -> Vec<Vec<String>> {
        let temp = TestDir::new("same-steps");
        let profiles = temp.path().join("profiles");
        let source = temp.path().join("x.endstate");
        fs::write(&source, bytes).expect("write source");
        let names = |copy: &str| {
            let mut names = directory_names(&profiles);
            for name in names.iter_mut().filter(|name| name.as_str() == copy) {
                *name = "<copy>".to_string();
            }
            names
        };
        let mut steps = Vec::new();

        let staged = stage_save_file(text(&source), text(&profiles)).expect("stage");
        let copy = staged_name(&staged);
        assert_eq!(fs::read(&staged).unwrap(), bytes);
        steps.push(names(&copy));

        let kept = keep_staged_save(&staged, "x.endstate", text(&profiles)).expect("keep");
        assert_eq!(fs::read(&kept).unwrap(), bytes);
        steps.push(names(&copy));

        let listed = crate::storage::list_profile_entries(text(&profiles)).expect("list");
        let listed_names = listed.iter().map(|entry| staged_name(&entry.path));
        steps.push(listed_names.collect());
        assert_eq!(listed[0].size, Some(bytes.len() as u64));

        crate::storage::delete_profile(&kept, text(&profiles)).expect("delete");
        steps.push(names(&copy));

        let refused = stage_save_file(text(&source), text(&profiles)).expect("stage again");
        discard_staged_save(&refused, text(&profiles)).expect("discard");
        steps.push(names(&staged_name(&refused)));
        steps
    }

    /// Import, list and delete do the same with a save and with bytes that are none: the
    /// name decides, and nothing here opens the file.
    #[test]
    fn a_save_and_other_bytes_named_as_one_take_the_same_steps() {
        let expected: Vec<Vec<String>> = vec![
            vec!["<copy>".to_string()],
            vec!["x.endstate".to_string()],
            vec!["x.endstate".to_string()],
            vec![],
            vec![],
        ];
        assert_eq!(steps_of(A_SAVE), expected);
        assert_eq!(steps_of(OTHER_BYTES), expected);
    }

    #[test]
    fn user_provided_final_names_sanitize_windows_devices() {
        let temp = TestDir::new("device-name");
        let profiles = temp.path().join("profiles");

        for (unsafe_name, safe_name) in [
            ("NUL.jsonc", "_NUL.jsonc"),
            ("COM¹.jsonc", "_COM¹.jsonc"),
            ("COM².jsonc", "_COM².jsonc"),
            ("COM³.jsonc", "_COM³.jsonc"),
            ("LPT¹.jsonc", "_LPT¹.jsonc"),
            ("LPT².jsonc", "_LPT².jsonc"),
            ("LPT³.jsonc", "_LPT³.jsonc"),
        ] {
            let committed = import_profile_text(
                VALID_V2,
                unsafe_name,
                profiles.to_str().expect("profiles path"),
            )
            .expect("import device-named manifest");

            assert_eq!(PathBuf::from(committed), profiles.join(safe_name));
        }
    }

    #[test]
    fn payload_root_shape_is_enforced_without_pinning_it_to_the_capture_id() {
        for readable in [
            "configs/powertoys-135f78ef",
            "configs/windows-terminal-11bb6551",
            "configs/a",
        ] {
            assert!(
                validate_config_payload_root(readable).is_ok(),
                "readable payload root {readable:?} must be accepted"
            );
        }
        for rejected in [
            "payloads/powertoys",         // not under configs/
            "configs",                    // no directory at all
            "configs/",                   // empty segment
            "configs/powertoys/settings", // more than one directory deep
            "configs/powertoys/../other", // traversal
            r"configs\powertoys",         // not portable
        ] {
            assert!(
                validate_config_payload_root(rejected).is_err(),
                "payload root {rejected:?} must be rejected"
            );
        }
    }

    /// Regression: engine v2.27.5 (Artexis10/endstate#188) renamed bundle payload
    /// folders to a readable label plus a short hash, decoupling `payloadRoot`
    /// from `captureId`. This validator still demanded `configs/<captureId>`, so
    /// importing any freshly captured profile failed — the GUI surfaced only
    /// "We couldn't import <file>. Please try again."
    #[test]
    fn generation_capture_accepts_a_readable_payload_root() {
        let mut value = valid_v2_value();
        first_config_capture_mut(&mut value)["payloadRoot"] =
            json!("configs/fixture-stable-135f78ef");

        let result = validate_profile_object(&value);
        assert!(
            result.valid,
            "readable generation payload root rejected: {:?}",
            result.errors
        );
    }

    #[test]
    fn legacy_lane_accepts_a_readable_payload_root() {
        let mut value = valid_v2_with_legacy_lane();
        value["legacyConfigLanes"][0]["payloadRoot"] = json!("configs/example-0d7a3cc2");
        value["restore"][0]["source"] = json!("configs/example-0d7a3cc2/settings.json");

        let result = validate_profile_object(&value);
        assert!(
            result.valid,
            "readable legacy payload root rejected: {:?}",
            result.errors
        );
    }

    /// Identity no longer implies the directory, so uniqueness needs its own guard.
    #[test]
    fn generation_captures_may_not_share_a_payload_root() {
        let mut value = valid_v2_value();
        let mut duplicate = value["configCaptures"][0].clone();
        duplicate["captureId"] = json!("fixture-stable-preferences-second");
        value["configCaptures"]
            .as_array_mut()
            .expect("configCaptures array")
            .push(duplicate);

        let result = validate_profile_object(&value);
        assert!(
            !result.valid,
            "two captures sharing one payloadRoot must be rejected"
        );
    }
}

#[cfg(test)]
mod external_target_tests {
    use super::{is_openable_folder, open_external, open_folder, web_link};

    /// A scratch folder holding a file and an `.app` folder, so the refusals below are about the
    /// target and not about a missing path.
    fn scratch() -> (tempfile::TempDir, String, String, String) {
        let folder = tempfile::tempdir().expect("temp dir");
        let folder_path = folder.path().to_string_lossy().to_string();
        let file_path = folder.path().join("run.sh");
        std::fs::write(&file_path, "#!/bin/sh\n").expect("file");
        let bundle = folder.path().join("Editor.app");
        std::fs::create_dir(&bundle).expect("bundle");
        (
            folder,
            folder_path,
            file_path.to_string_lossy().to_string(),
            bundle.to_string_lossy().to_string(),
        )
    }

    #[test]
    fn web_links_and_existing_folders_are_the_only_targets_open_external_takes() {
        let (_scratch, folder, file, bundle) = scratch();

        assert!(web_link("https://example.com/checkout?plan=a&seat=2").is_some());
        assert!(web_link("HTTP://example.com").is_some());
        assert!(is_openable_folder(&folder));

        for refused in [
            "",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "ms-settings:privacy",
            "mailto:someone@example.com",
            "ftp://example.com/file",
            "https://",
            "https:///no-host",
            "https:\\\\no-host",
            "https://example.com/a b",
            "https://example.com/\nsecond",
            "relative/folder",
            file.as_str(),
            bundle.as_str(),
            "/definitely/not/a/folder",
        ] {
            assert!(web_link(refused).is_none(), "{refused:?} read as a link");
            assert!(!is_openable_folder(refused), "{refused:?} read as a folder");
            // A refused target never reaches a process, so this stays side-effect free.
            assert!(open_external(refused).is_err(), "{refused:?}");
        }
    }

    #[test]
    fn open_folder_takes_an_existing_folder_and_nothing_else() {
        let (_scratch, _folder, file, bundle) = scratch();
        // The four targets the renderer must not be able to start, and the rest of the refusals.
        for refused in [
            file.as_str(),
            "file:///etc/passwd",
            "ms-settings:privacy",
            "relative/thing",
            "https://example.com/",
            bundle.as_str(),
            "",
        ] {
            assert!(open_folder(refused).is_err(), "{refused:?}");
        }
    }

    #[test]
    #[cfg(unix)]
    fn a_double_slash_prefix_is_judged_like_any_folder() {
        // A storage folder on a share (`\\server\share`) must stay openable, so the
        // prefix alone refuses nothing. On Unix `//` is the root folder, which exists.
        assert!(is_openable_folder("//"));
        assert!(!is_openable_folder("//no-such-folder-endstate/share"));
    }

    #[test]
    fn a_link_reaches_the_opener_in_its_serialized_form() {
        // A quote would reach explorer's own command-line parser as written.
        assert_eq!(
            web_link("https://example.com/a\"b?x=1").as_deref(),
            Some("https://example.com/a%22b?x=1")
        );
        assert_eq!(
            web_link("HTTPS://Example.COM").as_deref(),
            Some("https://example.com/")
        );
    }
}

#[cfg(test)]
mod replace_text_file_tests {
    use super::replace_text_file;

    #[test]
    fn replaces_a_file_and_leaves_no_other_one() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("summary.json");
        for content in ["one", "two"] {
            replace_text_file(path.to_str().unwrap(), content).unwrap();
            assert_eq!(std::fs::read_to_string(&path).unwrap(), content);
        }
        assert_eq!(std::fs::read_dir(folder.path()).unwrap().count(), 1);
    }

    #[test]
    fn leaves_nothing_behind_when_it_cannot_write() {
        let folder = tempfile::tempdir().unwrap();
        // A folder stands at the name of the file.
        let path = folder.path().join("summary.json");
        std::fs::create_dir_all(path.join("inside")).unwrap();
        assert!(replace_text_file(path.to_str().unwrap(), "one").is_err());
        assert_eq!(std::fs::read_dir(folder.path()).unwrap().count(), 1);
    }
}

#[cfg(test)]
mod capture_cache_tests {
    use super::clean_cache;
    use std::fs;

    #[test]
    fn only_the_file_of_a_sign_up_stays_and_is_named() {
        let folder = tempfile::tempdir().unwrap();
        let path = |name: &str| folder.path().join(name);
        for name in [
            "recovery-1730000000000-a1b2c3.txt",
            "work.endstate",
            "recovery-1.jsonc",
        ] {
            let key = format!("# Remark of the engine\n\n{}\n", "word ".repeat(24));
            fs::write(path(name), key).unwrap();
        }
        fs::write(
            path("recovery-2.txt"),
            "# Remark of the engine\n\nword word\n",
        )
        .unwrap();
        fs::write(path("recovery-3.txt"), [0xff, 0xfe, 0x00]).unwrap();
        let key = path("recovery-1730000000000-a1b2c3.txt");
        assert_eq!(clean_cache(folder.path()), [key.to_string_lossy()]);
        assert!(key.exists());
        assert!(path("recovery-2.txt").exists() && path("recovery-3.txt").exists());
        assert!(!path("work.endstate").exists() && !path("recovery-1.jsonc").exists());
        assert!(clean_cache(&path("missing")).is_empty());

        fs::create_dir_all(path("capture_1.endstate")).unwrap();
        fs::create_dir_all(path("capture_mine").join("more")).unwrap();
        clean_cache(folder.path());
        assert!(!path("capture_1.endstate").exists() && path("capture_mine").exists());
    }

    #[test]
    fn a_byte_order_mark_does_not_hide_a_key() {
        let folder = tempfile::tempdir().unwrap();
        let key = folder.path().join("recovery-1.txt");
        for remark in ["# Remark of the engine\n\n", ""] {
            let text = format!("\u{feff}{remark}{}\n", "word ".repeat(24));
            fs::write(&key, text).unwrap();
            assert_eq!(clean_cache(folder.path()), [key.to_string_lossy()]);
        }
    }

    // `key-file.test.ts` has the same cases.
    #[test]
    fn a_line_of_a_person_beside_the_key_does_not_hide_it() {
        let key = ["word"; 24].join(" ");
        let many = ["word"; 24].join("\n");
        for text in [
            format!("# A remark\n\n{key}\nthis is my key, keep it\n"),
            format!("my key\r\n{key}\r\n"),
            format!("# A remark\n{many}\n"),
        ] {
            assert!(super::has_key(&text), "{text}");
        }
        for text in [
            format!("{key}\n{key}\n"),
            format!("my key\n{many}\n"),
            format!("# {key}\n"),
            format!("{key} word\n"),
            key.replacen("word", "w0rd", 1),
            key.replacen("word", "Word", 1),
            key.replacen("word", "to", 1),
            key.replacen("word", "wordwordw", 1),
        ] {
            assert!(!super::has_key(&text), "{text}");
        }
    }

    #[test]
    fn only_a_place_right_in_the_folder_counts_as_in_it() {
        let folder = tempfile::tempdir().unwrap();
        let cache = folder.path().join("captures");
        fs::create_dir_all(cache.join("mine")).unwrap();
        let is_in = |path: &std::path::Path| super::is_directly_in(path, &cache);
        assert!(is_in(&cache.join("copy.txt")));
        assert!(is_in(&cache.join("mine").join("..").join("copy.txt")));
        assert!(!is_in(&cache.join("mine").join("copy.txt")));
        assert!(!is_in(&folder.path().join("copy.txt")));
        assert!(!is_in(&folder.path().join("missing").join("copy.txt")));
        #[cfg(unix)]
        {
            let link = folder.path().join("link");
            std::os::unix::fs::symlink(&cache, &link).unwrap();
            assert!(is_in(&link.join("copy.txt")));
        }
    }

    /// Each way in which the app writes a copy to a place that a person chose. All refuse before they write.
    #[test]
    fn no_copy_goes_into_the_folder_that_each_start_empties() {
        let folder = tempfile::tempdir().unwrap();
        let text = |path: std::path::PathBuf| path.to_string_lossy().into_owned();
        let source = text(folder.path().join("work.endstate"));
        fs::write(&source, "a save").unwrap();
        let copy = text(super::capture_cache_dir().unwrap().join("copy.txt"));
        for refused in [
            super::copy_file(&source, &copy),
            super::write_file_base64(&copy, "YQ=="),
            super::refuse_own_cache(&copy),
            crate::storage::save_profile(&copy, "{}", None, false),
        ] {
            assert!(refused
                .unwrap_err()
                .starts_with("Endstate empties this folder"));
        }
        let opened = crate::opened_saves::make(folder.path()).unwrap();
        for place in [
            opened.join("copy.endstate"),
            opened.join("new").join("copy.endstate"),
        ] {
            assert!(super::copy_file(&source, &text(place.clone())).is_err());
            assert!(super::stage_save_file(&source, &text(place)).is_err());
            assert!(!opened.join("new").exists());
        }
        let elsewhere = text(folder.path().join("copy.endstate"));
        super::copy_file(&source, &elsewhere).unwrap();
        super::write_file_base64(&text(folder.path().join("copy.pdf")), "YQ==").unwrap();
        assert_eq!(fs::read_to_string(elsewhere).unwrap(), "a save");
    }

    /// The page of the recovery key chooses what it says by these texts (`lookForKey` in key-file.ts).
    #[test]
    fn a_file_that_is_gone_damaged_or_shut_has_its_own_error() {
        let folder = tempfile::tempdir().unwrap();
        let read = |name: &str| super::read_text_file(&folder.path().join(name).to_string_lossy());
        assert_eq!(read("gone.txt").unwrap_err(), "File does not exist");
        fs::write(folder.path().join("damaged.txt"), [0xff, 0xfe, 0x00]).unwrap();
        assert_eq!(read("damaged.txt").unwrap_err(), "File is not text");
        // No system reads a folder as a file, so it stands for each file that cannot be opened.
        fs::create_dir(folder.path().join("shut.txt")).unwrap();
        assert!(read("shut.txt")
            .unwrap_err()
            .starts_with("Failed to read file: "));
    }

    #[cfg(unix)]
    #[test]
    fn two_ways_to_one_save_have_one_real_path() {
        let folder = tempfile::tempdir().unwrap();
        let text = |name: &str| folder.path().join(name).to_string_lossy().into_owned();
        fs::create_dir_all(text("disk/Setups/studio")).unwrap();
        std::os::unix::fs::symlink(text("disk/Setups"), text("Setups")).unwrap();
        let real = super::real_paths(vec![
            text("Setups/studio"),
            text("disk/Setups/studio"),
            text("gone"),
        ]);
        assert_eq!(real[0], real[1]);
        assert_eq!(real[2], text("gone"));
    }
}

#[cfg(all(test, unix))]
mod run_to_end_tests {
    use super::{run_to_end, Command};

    fn shell(script: &str, input: &str) -> std::process::Output {
        run_to_end(Command::new("sh").args(["-c", script]), Some(input.into())).unwrap()
    }

    #[test]
    fn a_program_that_ends_without_reading_its_input_still_answers() {
        // More than a pipe holds, so the write is under way when the program ends.
        let input = "an invented password".repeat(20_000);
        let output = shell("exec <&-; echo taken; exit 1", &input);
        assert_eq!(output.stdout, b"taken\n");
        assert_eq!(output.status.code(), Some(1));
    }

    #[test]
    fn the_input_arrives_whole_and_ends() {
        assert_eq!(shell("cat", " two words \n").stdout, b" two words \n");
    }
}
