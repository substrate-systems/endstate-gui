//! Reads the run folders the GUI saves under `<profiles>/Runs/<run id>/`.
//!
//! A run id is a UTC timestamp, so name order is time order. The frontend names the folder that holds
//! the runs and the summary file, so the layout stays defined in one place (`src/lib/run-artifacts.ts`).
use serde::Serialize;
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedRun {
    pub run_id: String,
    /// The summary file as JSON. The frontend checks its shape against the summary schema.
    pub summary: serde_json::Value,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedRuns {
    /// The newest runs whose summary could be read, newest first.
    pub runs: Vec<SavedRun>,
    /// Every run folder in the Runs folder, so a caller can say how many it does not show.
    pub total: usize,
}

/// Read the newest `limit` run summaries and count the run folders.
///
/// A missing Runs folder holds no runs. A Runs folder that cannot be read is an error, so a caller
/// never shows an unreadable history as an empty one. A run folder without a readable summary counts
/// in the total and is left out of the list.
pub fn list_saved_runs(
    runs_directory: &str,
    summary_file: &str,
    limit: usize,
) -> Result<SavedRuns, String> {
    if Path::new(summary_file)
        .file_name()
        .and_then(|name| name.to_str())
        != Some(summary_file)
    {
        return Err("The summary file must be a file name.".to_string());
    }
    let entries = match fs::read_dir(runs_directory) {
        Ok(entries) => entries,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Ok(SavedRuns {
                runs: Vec::new(),
                total: 0,
            })
        }
        Err(error) => return Err(format!("Failed to read the saved runs: {error}")),
    };

    let mut run_ids = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| format!("Failed to read the saved runs: {error}"))?;
        if entry.path().is_dir() {
            run_ids.push(entry.file_name().to_string_lossy().into_owned());
        }
    }
    run_ids.sort_unstable_by(|left, right| right.cmp(left));
    let total = run_ids.len();

    let runs = run_ids
        .into_iter()
        .filter_map(|run_id| {
            let text =
                fs::read_to_string(Path::new(runs_directory).join(&run_id).join(summary_file))
                    .ok()?;
            let summary = serde_json::from_str(&text).ok()?;
            Some(SavedRun { run_id, summary })
        })
        .take(limit)
        .collect();
    Ok(SavedRuns { runs, total })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SUMMARY_FILE: &str = "summary.json";

    fn run_id(index: usize) -> String {
        format!("2026-01-01T00-00-{index:02}_abcd")
    }

    /// Save runs numbered 0..count; a later number is a later run.
    fn save_runs(runs_directory: &Path, count: usize) {
        for index in 0..count {
            let folder = runs_directory.join(run_id(index));
            fs::create_dir_all(&folder).unwrap();
            fs::write(
                folder.join(SUMMARY_FILE),
                format!(r#"{{"runId":"{}","mode":"capture"}}"#, run_id(index)),
            )
            .unwrap();
        }
    }

    fn listed(runs_directory: &Path, limit: usize) -> SavedRuns {
        list_saved_runs(runs_directory.to_str().unwrap(), SUMMARY_FILE, limit).unwrap()
    }

    #[test]
    fn a_missing_runs_folder_holds_no_runs() {
        let directory = tempfile::tempdir().unwrap();
        let result = listed(&directory.path().join("Runs"), 50);
        assert_eq!((result.runs.len(), result.total), (0, 0));
    }

    #[test]
    fn an_empty_runs_folder_holds_no_runs() {
        let directory = tempfile::tempdir().unwrap();
        let result = listed(directory.path(), 50);
        assert_eq!((result.runs.len(), result.total), (0, 0));
    }

    #[test]
    fn nine_runs_are_all_listed_newest_first() {
        let directory = tempfile::tempdir().unwrap();
        save_runs(directory.path(), 9);
        let result = listed(directory.path(), 50);

        assert_eq!(result.total, 9);
        let ids: Vec<_> = result.runs.iter().map(|run| run.run_id.clone()).collect();
        assert_eq!(ids, (0..9).rev().map(run_id).collect::<Vec<_>>());
        assert_eq!(result.runs[0].summary["mode"], "capture");
    }

    #[test]
    fn sixty_runs_list_the_newest_fifty_and_count_all_sixty() {
        let directory = tempfile::tempdir().unwrap();
        save_runs(directory.path(), 60);
        let result = listed(directory.path(), 50);

        assert_eq!(result.total, 60);
        assert_eq!(result.runs.len(), 50);
        assert_eq!(result.runs[0].run_id, run_id(59));
        assert_eq!(result.runs[49].run_id, run_id(10));
    }

    #[test]
    fn a_folder_without_a_summary_counts_but_takes_no_place_in_the_list() {
        let directory = tempfile::tempdir().unwrap();
        save_runs(directory.path(), 3);
        // The newest folder has no summary, and the next one holds a summary that is not JSON.
        fs::create_dir_all(directory.path().join(run_id(5))).unwrap();
        fs::create_dir_all(directory.path().join(run_id(4))).unwrap();
        fs::write(
            directory.path().join(run_id(4)).join(SUMMARY_FILE),
            "{ not json",
        )
        .unwrap();
        // A loose file in the Runs folder is not a run.
        fs::write(directory.path().join("notes.txt"), "x").unwrap();

        let result = listed(directory.path(), 2);
        assert_eq!(result.total, 5);
        let ids: Vec<_> = result.runs.iter().map(|run| run.run_id.clone()).collect();
        assert_eq!(ids, vec![run_id(2), run_id(1)]);
    }

    #[test]
    fn a_runs_path_that_is_a_file_cannot_be_read() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("Runs");
        fs::write(&file, "x").unwrap();

        let error = list_saved_runs(file.to_str().unwrap(), SUMMARY_FILE, 50).unwrap_err();
        assert!(
            error.starts_with("Failed to read the saved runs"),
            "{error}"
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_runs_folder_that_cannot_be_opened_is_an_error_not_an_empty_list() {
        use std::os::unix::fs::PermissionsExt;
        let directory = tempfile::tempdir().unwrap();
        save_runs(directory.path(), 2);
        fs::set_permissions(directory.path(), fs::Permissions::from_mode(0o000)).unwrap();
        // A process that may read anything (root) cannot make a folder unreadable; there is nothing to prove then.
        let readable_anyway = fs::read_dir(directory.path()).is_ok();
        let result = list_saved_runs(directory.path().to_str().unwrap(), SUMMARY_FILE, 50);
        fs::set_permissions(directory.path(), fs::Permissions::from_mode(0o755)).unwrap();

        if !readable_anyway {
            assert!(result
                .unwrap_err()
                .starts_with("Failed to read the saved runs"));
        }
    }

    #[test]
    fn a_summary_file_name_with_a_folder_part_is_refused() {
        let directory = tempfile::tempdir().unwrap();
        for name in ["../summary.json", "a/summary.json", ""] {
            assert!(
                list_saved_runs(directory.path().to_str().unwrap(), name, 50).is_err(),
                "{name}"
            );
        }
    }
}
