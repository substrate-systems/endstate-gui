//! The end of the app, in the one place that each way out of it passes.

use tauri::{AppHandle, Manager, Resource, Runtime};

/// Tauri drops its resources in `cleanup_before_exit`. Each end of the app goes through that: the last window closed,
/// an exit or a restart that the page asks for, and the updater on Windows, which then ends the process without an
/// event. So the work lies in the drop, and not in `RunEvent::Exit`.
struct OpenedSaves(std::path::PathBuf);

impl Resource for OpenedSaves {}

impl Drop for OpenedSaves {
    fn drop(&mut self) {
        endstate_engine_core::ending::RUNS.end(&self.0);
    }
}

/// From now on, the end of the app removes the opened saves without a setup, and the captures. Call it in `setup`, never earlier: a
/// second start of the app ends in a plugin before that, and must not remove what the first one has open.
pub fn remove_opened_saves<R: Runtime>(app: &AppHandle<R>) {
    match app.path().app_local_data_dir() {
        Ok(folder) => {
            app.resources_table().add(OpenedSaves(folder));
        }
        Err(e) => eprintln!("The opened saves stay until the next start: {e}"),
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use endstate_engine_core::opened_saves::{keep, make};
    use tauri::test::{mock_builder, mock_context, noop_assets, MockRuntime};

    /// An app with two opened saves. A setup began with the second one.
    fn app() -> (tauri::App<MockRuntime>, [std::path::PathBuf; 2]) {
        let app = mock_builder()
            .setup(|app| {
                remove_opened_saves(app.handle());
                Ok(())
            })
            .build(mock_context(noop_assets()))
            .unwrap();
        let data = app.path().app_local_data_dir().unwrap();
        let folders = [make(&data).unwrap(), make(&data).unwrap()];
        for folder in &folders {
            std::fs::write(folder.join("studio.endstate"), "readable").unwrap();
        }
        keep(&data, &folders[1].to_string_lossy()).unwrap();
        std::fs::write(a_capture(), "readable").unwrap();
        (app, folders)
    }

    /// A capture in the cache of the app.
    fn a_capture() -> std::path::PathBuf {
        let cache = endstate_engine_core::cmd::get_capture_cache_directory().unwrap();
        std::path::Path::new(&cache).join("capture_one.endstate")
    }

    /// One test, because each end is the end of the whole program and the folder of the app is the same.
    #[test]
    fn each_end_of_the_app_removes_the_readable_saves_without_a_setup() {
        let data = tempfile::tempdir().unwrap();
        std::env::set_var("XDG_DATA_HOME", data.path());
        std::env::set_var("XDG_CACHE_HOME", data.path());

        // Closed: the last window goes.
        let (app, [looked_at, set_up]) = self::app();
        let window = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        app.run(move |_, event| {
            if matches!(event, tauri::RunEvent::Ready) {
                window.close().unwrap();
            }
        });
        assert!(!looked_at.exists() && set_up.exists() && !a_capture().exists());

        // Started again for an update: what the restart and the updater call before they end the process.
        let (app, [looked_at, set_up]) = self::app();
        remove_opened_saves(app.handle());
        app.handle().cleanup_before_exit();
        assert!(!looked_at.exists() && set_up.exists() && !a_capture().exists());
    }
}
