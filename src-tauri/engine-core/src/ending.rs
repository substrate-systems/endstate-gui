//! What the end of the app does with the engine and with readable saves.
//!
//! Each run of the engine registers here. At the end of the app, a lock and an unlock get the signal to stop, and the
//! engine then removes its unfinished file. A run that reads an opened save without a setup comes to its own end, because
//! a stopped one leaves what it unpacked. After that the folders of those saves go. A setup that began goes on, as its
//! save has the mark of `opened_saves::keep`.

use crate::opened_saves;
use parking_lot::{Condvar, Mutex};
use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::time::{Duration, Instant};

/// How long the runs get to end. After that all of them are asked to stop, and then they are killed.
const TO_END: Duration = Duration::from_secs(10);
/// A run that has just started on Windows has no console yet, so it hears nothing. Another signal harms none.
const AGAIN: Duration = Duration::from_millis(250);
/// How long a run gets after the second question, and the system to end a killed one.
const TO_DIE: Duration = Duration::from_secs(1);

/// The name of a locked save before it takes the place of an older one. `lockSaveOver` in locked-save.ts makes it.
const BESIDE: &str = "Endstate locks ";

/// The runs of this app.
pub static RUNS: Runs = Runs::new();

pub struct Runs {
    state: Mutex<State>,
    one_ended: Condvar,
}

struct State {
    is_ending: bool,
    /// By process id. An id is unique here, because an entry goes when its process is gone.
    running: Vec<(u32, Vec<OsString>)>,
    /// Locked saves that may still wait for the place of an older file.
    beside: Vec<PathBuf>,
}

/// A run of the engine. It counts as running until this is dropped, so wait for the child first.
pub struct Run<'a> {
    pub child: Child,
    pub entry: Entry<'a>,
}

pub struct Entry<'a> {
    runs: &'a Runs,
    id: u32,
}

impl Drop for Entry<'_> {
    fn drop(&mut self) {
        let mut state = self.runs.state.lock();
        state.running.retain(|(id, _)| *id != self.id);
        self.runs.one_ended.notify_all();
    }
}

impl Runs {
    const fn new() -> Self {
        Self {
            state: Mutex::new(State {
                is_ending: false,
                running: Vec::new(),
                beside: Vec::new(),
            }),
            one_ended: Condvar::new(),
        }
    }

    /// Starts a run. Once the app is at its end it starts none.
    pub fn spawn(&self, command: &mut Command) -> io::Result<Run<'_>> {
        // The lock is held over the start, so the end of the app sees each run that started.
        let mut state = self.state.lock();
        if state.is_ending {
            return Err(io::Error::other("Endstate closes."));
        }
        let child = command.spawn()?;
        let args: Vec<_> = command.get_args().map(OsString::from).collect();
        state.beside.extend(beside(&args));
        let id = child.id();
        state.running.push((id, args));
        Ok(Run {
            child,
            entry: Entry { runs: self, id },
        })
    }

    /// The end of the app: closed, or started again for an update. Afterwards no readable save without a setup is left.
    pub fn end(&self, app_data: &Path) {
        self.end_within(app_data, TO_END);
    }

    fn end_within(&self, app_data: &Path, to_end: Duration) {
        let unstarted = opened_saves::unstarted(app_data);
        let is_lock = |args: &[OsString]| {
            args.first()
                .is_some_and(|name| name == "lock" || name == "unlock")
        };
        let reads_one = |args: &[OsString]| {
            let args: Vec<_> = args.iter().map(|arg| arg.to_string_lossy()).collect();
            unstarted.iter().any(|folder| {
                args.iter()
                    .any(|arg| arg.contains(&*folder.to_string_lossy()))
            })
        };
        let mut state = self.state.lock();
        state.is_ending = true;
        // The locks are asked at once, and the others only when they take too long.
        for (end, all, wait) in [
            (system::ask_to_end as fn(u32), false, to_end),
            (system::ask_to_end, true, TO_DIE),
            (system::kill, true, TO_DIE),
        ] {
            let until = Instant::now() + wait;
            loop {
                let mut left = state
                    .running
                    .iter()
                    .filter(|(_, args)| is_lock(args) || reads_one(args))
                    .peekable();
                if left.peek().is_none() || Instant::now() >= until {
                    break;
                }
                left.filter(|(_, args)| all || is_lock(args))
                    .for_each(|(id, _)| end(*id));
                let again = until.min(Instant::now() + AGAIN);
                self.one_ended.wait_until(&mut state, again);
            }
        }
        // The older file is still whole, and nobody asked for a second one.
        for file in state.beside.drain(..) {
            let _ = std::fs::remove_file(file);
        }
        drop(state);
        match opened_saves::clean(app_data) {
            Ok(left) if left.failed.is_empty() => {}
            Ok(left) => eprintln!(
                "{} opened saves stay until the next start",
                left.failed.len()
            ),
            Err(e) => eprintln!("{e}"),
        }
    }
}

/// The new file of a lock over an older file.
fn beside(args: &[OsString]) -> Option<PathBuf> {
    let at = args.iter().position(|arg| arg == "--out")?;
    let out = Path::new(args.get(at + 1)?);
    let name = out.file_name()?.to_string_lossy();
    (args[0] == "lock" && name.starts_with(BESIDE)).then(|| out.to_path_buf())
}

#[cfg(unix)]
mod system {
    use rustix::process::{kill_process, Pid, Signal};

    fn send(id: u32, signal: Signal) {
        if let Some(pid) = i32::try_from(id).ok().and_then(Pid::from_raw) {
            let _ = kill_process(pid, signal);
        }
    }

    pub fn ask_to_end(id: u32) {
        send(id, Signal::TERM);
    }

    pub fn kill(id: u32) {
        send(id, Signal::KILL);
    }
}

#[cfg(windows)]
mod system {
    use parking_lot::Mutex;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::{Duration, Instant};
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Console::{
        AttachConsole, FreeConsole, GenerateConsoleCtrlEvent, SetConsoleCtrlHandler,
        CTRL_BREAK_EVENT,
    };
    use windows_sys::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};

    /// This app is at one console at a time.
    static AT_CONSOLE: Mutex<()> = Mutex::new(());
    static HEARD: AtomicBool = AtomicBool::new(false);

    /// The event comes to this app too, as it is at the same console for that moment. Without this it would end the app.
    unsafe extern "system" fn goes_on(_event: u32) -> BOOL {
        HEARD.store(true, Ordering::SeqCst);
        1
    }

    /// The engine has a console without a window (`build_engine_command`), and only a program at that console can send
    /// it an event. Ctrl-Break, because a program can inherit that it ignores Ctrl-C. The engine knows both.
    pub fn ask_to_end(id: u32) {
        let _alone = AT_CONSOLE.lock();
        // SAFETY: the calls take plain numbers and a function that lives as long as the program.
        unsafe {
            FreeConsole();
            if AttachConsole(id) == 0 {
                return;
            }
            // Windows forgets the function when the app goes to another console or leaves one. So it comes after the
            // first, and the app stays until the event was here.
            HEARD.store(false, Ordering::SeqCst);
            if SetConsoleCtrlHandler(Some(goes_on), 1) != 0
                && GenerateConsoleCtrlEvent(CTRL_BREAK_EVENT, 0) != 0
            {
                let until = Instant::now() + Duration::from_secs(1);
                while !HEARD.load(Ordering::SeqCst) && Instant::now() < until {
                    std::thread::sleep(Duration::from_millis(5));
                }
            }
            FreeConsole();
        }
    }

    pub fn kill(id: u32) {
        // SAFETY: the handle is checked, used here alone and closed once.
        unsafe {
            let process = OpenProcess(PROCESS_TERMINATE, 0, id);
            if !process.is_null() {
                TerminateProcess(process, 1);
                CloseHandle(process);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::process::{ExitStatus, Stdio};

    /// The program that the tests start: this file of tests, with one test that waits. It takes the other words of the
    /// engine as filters for names of tests, and no other test is ignored.
    #[test]
    #[ignore = "other tests start it as a program"]
    fn waits() {
        std::thread::sleep(Duration::from_secs(60));
    }

    fn engine(args: &[&str]) -> Command {
        let (name, rest) = args.split_first().unwrap();
        let args = [&[*name, "--ignored", "ending::tests::waits", "--"], rest].concat();
        let mut command = crate::cmd::build_engine_command(
            std::env::current_exe().unwrap(),
            &args.iter().map(|arg| arg.to_string()).collect::<Vec<_>>(),
        );
        command.stdout(Stdio::null()).stderr(Stdio::null());
        command
    }

    /// Starts a run as the app does, and gives its end.
    fn start(
        runs: &'static Runs,
        mut command: Command,
    ) -> std::thread::JoinHandle<(ExitStatus, Duration)> {
        let started = Instant::now();
        let Run { mut child, entry } = runs.spawn(&mut command).unwrap();
        std::thread::spawn(move || {
            let status = child.wait().unwrap();
            drop(entry);
            (status, started.elapsed())
        })
    }

    fn runs() -> &'static Runs {
        Box::leak(Box::new(Runs::new()))
    }

    fn opened(app_data: &Path) -> (PathBuf, String) {
        let folder = opened_saves::make(app_data).unwrap();
        let save = folder.join("studio.endstate");
        fs::write(&save, "readable").unwrap();
        (folder, save.to_string_lossy().into_owned())
    }

    #[test]
    fn the_end_of_the_app_removes_each_opened_save_without_a_setup() {
        let data = tempfile::tempdir().unwrap();
        let (looked_at, _) = opened(data.path());
        let (set_up, _) = opened(data.path());
        opened_saves::keep(data.path(), &set_up.to_string_lossy()).unwrap();

        runs().end(data.path());

        assert!(!looked_at.exists());
        assert!(set_up.join("studio.endstate").exists());
    }

    #[test]
    fn without_an_opened_save_the_end_does_nothing() {
        let data = tempfile::tempdir().unwrap();
        runs().end(data.path());
        runs().end(&data.path().join("gone"));
        assert_eq!(fs::read_dir(data.path()).unwrap().count(), 0);
    }

    #[test]
    fn it_first_ends_the_runs_that_use_such_a_save() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let (folder, save) = opened(data.path());
        let (set_up, its_save) = opened(data.path());
        opened_saves::keep(data.path(), &set_up.to_string_lossy()).unwrap();
        let unlock = start(runs, engine(&["unlock", "--out", "elsewhere"]));
        let look = start(runs, engine(&["plan", "--manifest", &save]));
        let mut setup = engine(&["apply", "--manifest", &its_save]);
        let mut setup = runs.spawn(&mut setup).unwrap();

        runs.end_within(data.path(), Duration::from_secs(3));

        for run in [unlock, look] {
            let (status, after) = run.join().unwrap();
            assert!(after < Duration::from_secs(30), "the run ended by itself");
            // A kill would say 9 here, or 1 on Windows, and the engine could not remove its file.
            #[cfg(unix)]
            assert_eq!(
                std::os::unix::process::ExitStatusExt::signal(&status),
                Some(15)
            );
            #[cfg(windows)]
            assert_eq!(status.code(), Some(0xC000013A_u32 as i32));
        }
        assert!(!folder.exists());
        assert!(set_up.exists());
        assert!(
            setup.child.try_wait().unwrap().is_none(),
            "the setup goes on"
        );
        setup.child.kill().unwrap();
        setup.child.wait().unwrap();
        assert!(runs.spawn(&mut engine(&["unlock"])).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn a_look_comes_to_its_own_end_and_removes_what_it_unpacked() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let (folder, save) = opened(data.path());
        let unpacked = data.path().join("unpacked");
        fs::write(&unpacked, "readable").unwrap();
        let mut command = Command::new("sh");
        let script = format!("sleep 0.4; rm '{}'", unpacked.display());
        command.args(["-c", &script, "plan", "--manifest", &save]);
        let run = start(runs, command);

        runs.end(data.path());

        assert!(run.join().unwrap().0.success());
        assert!(!folder.exists() && !unpacked.exists());
    }

    #[cfg(unix)]
    #[test]
    fn a_run_that_does_not_listen_is_killed() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let (folder, save) = opened(data.path());
        let ready = data.path().join("ready");
        // `exec` would lose the trap, so the shell waits for the end of short sleeps.
        let script = format!(
            "trap '' TERM; : > '{}'; while :; do sleep 0.05; done",
            ready.display()
        );
        let mut command = Command::new("sh");
        command.args(["-c", &script, "unlock", "--out", &save]);
        let run = start(runs, command);
        while !ready.exists() {
            std::thread::sleep(Duration::from_millis(5));
        }

        runs.end_within(data.path(), Duration::from_millis(100));

        let (status, _) = run.join().unwrap();
        assert_eq!(
            std::os::unix::process::ExitStatusExt::signal(&status),
            Some(9)
        );
        assert!(!folder.exists());
    }

    #[test]
    fn a_locked_save_that_still_waits_for_the_place_of_an_older_one_goes() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let file = |name: &str| {
            let path = data.path().join(name);
            fs::write(&path, "age-encryption.org/v1\n").unwrap();
            path
        };
        let (old, beside) = (
            file("studio (locked).endstate"),
            file("Endstate locks x.endstate"),
        );
        let finished = file("desk (locked).endstate");
        for out in [&beside, &finished] {
            let run = start(runs, engine(&["lock", "--out", &out.to_string_lossy()]));
            drop(run);
        }

        runs.end(data.path());

        assert!(!beside.exists());
        assert!(old.exists() && finished.exists());
    }
}
