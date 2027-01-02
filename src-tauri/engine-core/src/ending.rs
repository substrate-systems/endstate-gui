//! What the end of the app does with the engine and with readable saves.
//!
//! Each run of the engine registers here. At the end of the app, a lock and an unlock get the signal to stop, and the
//! engine then removes its unfinished file. No other run listens, and a stopped one would leave what it unpacked. So the
//! app waits a moment for a run that reads a save which goes now, and never stops it: a run that takes longer comes to
//! its end without the app, as a setup does, and removes what it unpacked. After the wait the folders of the opened saves
//! go, and the captures. A setup that began keeps its save, which has the mark of `opened_saves::keep`.

use crate::{cmd, opened_saves};
use parking_lot::{Condvar, Mutex};
use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::time::{Duration, Instant};

/// How long the runs get to end. After that a lock or an unlock is killed, and nothing waits for the others.
const TO_END: Duration = Duration::from_secs(10);
/// A run that has just started on Windows has no console yet, so it hears nothing. Another signal harms none.
const AGAIN: Duration = Duration::from_millis(250);
/// How long the system gets to end a killed run, and to give up a file that a run has open.
const TO_DIE: Duration = Duration::from_secs(1);

/// The name of a locked save before it takes the place of an older one. `lockSaveOver` in locked-save.ts makes it.
const BESIDE: &str = "Endstate locks ";
/// How the name of each capture starts, and of the file that the engine writes before it has that name.
const CAPTURES: [&str; 2] = ["capture_", ".capture_"];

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
    /// Unfinished locked saves that are to take the place of an older file, by the run that writes them.
    beside: Vec<(u32, PathBuf)>,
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

impl Entry<'_> {
    /// The run ended well, so its file is finished and nothing here deletes it. At the end of the app no page is left to
    /// put it in the place of the older one, so then it still goes.
    pub fn ended_well(&self) {
        let mut state = self.runs.state.lock();
        if !state.is_ending {
            state.beside.retain(|(id, _)| *id != self.id);
        }
    }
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
        let id = child.id();
        // A file of an earlier run with this id is no file of this one.
        state.beside.extend(beside(&args).map(|file| (id, file)));
        state.running.push((id, args));
        Ok(Run {
            child,
            entry: Entry { runs: self, id },
        })
    }

    /// The end of the app: closed, or started again for an update. Afterwards no readable save is left that no setup uses,
    /// but for what a run still reads after the wait: the capture of an upload or of the kept save, and on Windows the
    /// opened save of a look. The next start removes those.
    pub fn end(&self, app_data: &Path) {
        self.end_within(app_data, cmd::capture_cache_dir().as_deref(), TO_END);
    }

    fn end_within(&self, app_data: &Path, captures: Option<&Path>, to_end: Duration) {
        let unstarted = opened_saves::unstarted(app_data);
        let is = |args: &[OsString], names: &[&str]| {
            args.first()
                .is_some_and(|name| names.iter().any(|one| name == one))
        };
        let is_lock = |args: &[OsString]| is(args, &["lock", "unlock"]);
        let reads = |args: &[OsString], place: &Path| {
            args.iter()
                .any(|arg| arg.to_string_lossy().contains(&*place.to_string_lossy()))
        };
        // A capture reads none. It can take minutes, and `unwritten` below is for it.
        let waits_for = |args: &[OsString]| {
            let reads_one = unstarted
                .iter()
                .map(PathBuf::as_path)
                .chain(captures)
                .any(|place| reads(args, place));
            is_lock(args) || (reads_one && !is(args, &["capture"]))
        };
        let mut state = self.state.lock();
        state.is_ending = true;
        for (end, only_locks, wait) in [
            (system::ask_to_end as fn(u32), false, to_end),
            (system::kill, true, TO_DIE),
        ] {
            let until = Instant::now() + wait;
            loop {
                let mut left = state
                    .running
                    .iter()
                    .filter(|(_, args)| is_lock(args) || (!only_locks && waits_for(args)))
                    .peekable();
                if left.peek().is_none() || Instant::now() >= until {
                    break;
                }
                left.filter(|(_, args)| is_lock(args))
                    .for_each(|(id, _)| end(*id));
                let again = until.min(Instant::now() + AGAIN);
                self.one_ended.wait_until(&mut state, again);
            }
        }
        // The older file is still whole, and nobody asked for a second one.
        for (_, file) in state.beside.drain(..) {
            let _ = fs::remove_file(file);
        }
        let running: Vec<_> = state.running.iter().map(|(_, args)| args.clone()).collect();
        drop(state);
        if let Some(folder) = captures {
            let (captures, readers): (Vec<_>, Vec<_>) =
                running.iter().partition(|args| is(args, &["capture"]));
            captures.iter().for_each(|args| unwritten(args, folder));
            remove_captures(folder, |file| readers.iter().any(|args| reads(args, file)));
        }
        // On Windows a file that a look has open stays for that moment.
        let until = Instant::now() + TO_DIE;
        loop {
            match opened_saves::clean(app_data) {
                Ok(left) if left.failed.is_empty() => {}
                Ok(_) if Instant::now() < until => {
                    std::thread::sleep(AGAIN);
                    continue;
                }
                Ok(left) => eprintln!(
                    "{} opened saves stay until the next start",
                    left.failed.len()
                ),
                Err(e) => eprintln!("{e}"),
            }
            return;
        }
    }
}

/// Keeps a capture that is still under way from writing its file, which nobody would see. An empty folder takes the
/// place, because the engine makes a missing folder anew but puts no file where a folder is. Then it removes what it
/// collected. The next start removes this folder (`clean_cache`).
fn unwritten(args: &[OsString], folder: &Path) {
    if let Some(out) = out_of(args).filter(|out| out.parent() == Some(folder)) {
        let _ = fs::create_dir(out);
    }
}

/// Removes the captures. Only ordinary files with such a name go, and a link is none. The file of a sign-up stays.
fn remove_captures(folder: &Path, is_read: impl Fn(&Path) -> bool) {
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if CAPTURES.iter().any(|start| name.starts_with(start))
            && entry.file_type().is_ok_and(|kind| kind.is_file())
            && !is_read(&entry.path())
        {
            if let Err(e) = fs::remove_file(entry.path()) {
                eprintln!("A capture stays until the next start: {e}");
            }
        }
    }
}

fn out_of(args: &[OsString]) -> Option<&Path> {
    let at = args.iter().position(|arg| arg == "--out")?;
    args.get(at + 1).map(Path::new)
}

/// The new file of a lock over an older file. Only a name of exactly the form that the app makes counts: a person can
/// give a save a name that starts the same.
fn beside(args: &[OsString]) -> Option<PathBuf> {
    let out = out_of(args)?;
    let name = out.file_name()?.to_str()?;
    let id = name.strip_prefix(BESIDE)?.strip_suffix(".endstate")?;
    (args[0] == "lock" && is_random_id(id)).then(|| out.to_path_buf())
}

/// The form of `crypto.randomUUID()`.
fn is_random_id(text: &str) -> bool {
    text.len() == 36
        && text.bytes().enumerate().all(|(at, byte)| match at {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => matches!(byte, b'0'..=b'9' | b'a'..=b'f'),
        })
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
    use std::process::{ExitStatus, Stdio};

    /// The program that the tests start: this file of tests, with one test that waits. It takes the other words of the
    /// engine as filters for names of tests, and no other test is ignored. With a folder in `UNPACKED` it is a look of the
    /// engine: after a while it writes to its output, which nobody may read any more, and removes that folder.
    #[test]
    #[ignore = "other tests start it as a program"]
    fn waits() {
        use std::io::Write;
        let Some(unpacked) = std::env::var_os(UNPACKED) else {
            return std::thread::sleep(Duration::from_secs(60));
        };
        std::thread::sleep(Duration::from_secs(1));
        let _ = writeln!(io::stdout(), "an answer");
        fs::remove_dir_all(unpacked).unwrap();
    }

    const UNPACKED: &str = "ENDSTATE_TEST_UNPACKED";

    /// The end of the app, with no folder of captures. `end` would take the one of the person who runs the tests.
    fn end(runs: &Runs, app_data: &Path) {
        runs.end_within(app_data, None, TO_END);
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

        end(runs(), data.path());

        assert!(!looked_at.exists());
        assert!(set_up.join("studio.endstate").exists());
    }

    #[test]
    fn without_an_opened_save_the_end_does_nothing() {
        let data = tempfile::tempdir().unwrap();
        end(runs(), data.path());
        end(runs(), &data.path().join("gone"));
        assert_eq!(fs::read_dir(data.path()).unwrap().count(), 0);
    }

    #[test]
    fn it_first_ends_the_lock_or_the_unlock_and_no_other_run() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let (folder, _) = opened(data.path());
        let (set_up, its_save) = opened(data.path());
        opened_saves::keep(data.path(), &set_up.to_string_lossy()).unwrap();
        let unlock = start(runs, engine(&["unlock", "--out", "elsewhere"]));
        let mut setup = engine(&["apply", "--manifest", &its_save]);
        let mut setup = runs.spawn(&mut setup).unwrap();

        runs.end_within(data.path(), None, Duration::from_secs(3));

        let (status, after) = unlock.join().unwrap();
        assert!(after < Duration::from_secs(30), "the run ended by itself");
        // A kill would say 9 here, or 1 on Windows, and the engine could not remove its file.
        #[cfg(unix)]
        assert_eq!(
            std::os::unix::process::ExitStatusExt::signal(&status),
            Some(15)
        );
        #[cfg(windows)]
        assert_eq!(status.code(), Some(0xC000013A_u32 as i32));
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

        end(runs, data.path());

        assert!(run.join().unwrap().0.success());
        assert!(!folder.exists() && !unpacked.exists());
    }

    /// On each system: the app is gone before the look has ended, so nobody reads its output.
    #[test]
    fn a_look_that_outlasts_the_wait_is_left_alone_and_still_removes_what_it_unpacked() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let (folder, save) = opened(data.path());
        let unpacked = data.path().join("unpacked");
        fs::create_dir(&unpacked).unwrap();
        fs::write(unpacked.join("manifest.jsonc"), "readable").unwrap();
        let mut command = engine(&["apply", "--dry-run", "--manifest", &save]);
        command.env(UNPACKED, &unpacked).stdout(Stdio::piped());
        let Run { mut child, entry } = runs.spawn(&mut command).unwrap();
        // The program is there once it writes its first lines.
        let mut output = io::BufReader::new(child.stdout.take().unwrap());
        for _ in 0..2 {
            io::BufRead::read_line(&mut output, &mut String::new()).unwrap();
        }

        runs.end_within(data.path(), None, Duration::from_millis(100));
        drop(output);

        assert!(!folder.exists() && unpacked.exists());
        assert!(child.try_wait().unwrap().is_none(), "the look goes on");
        child.wait().unwrap();
        drop(entry);
        assert!(!unpacked.exists());
    }

    #[cfg(unix)]
    #[test]
    fn a_lock_that_does_not_listen_is_killed() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let (folder, save) = opened(data.path());
        let ready = data.path().join("ready");
        // `exec` would lose the trap, so the shell waits for the end of short sleeps.
        let script = format!(
            "trap '' TERM; : > '{}'; while :; do sleep 0.05; done",
            ready.display()
        );
        // The name of the script is the first word, as the command is for the engine.
        fs::write(data.path().join("unlock"), script).unwrap();
        let mut command = Command::new("sh");
        command
            .args(["unlock", "--out", &save])
            .current_dir(data.path());
        let run = start(runs, command);
        while !ready.exists() {
            std::thread::sleep(Duration::from_millis(5));
        }

        runs.end_within(data.path(), None, Duration::from_millis(100));

        let (status, _) = run.join().unwrap();
        assert_eq!(
            std::os::unix::process::ExitStatusExt::signal(&status),
            Some(9)
        );
        assert!(!folder.exists());
    }

    #[test]
    fn of_the_locked_saves_only_an_unfinished_one_beside_an_older_file_goes() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let mut saves = [
            ("Endstate locks 0b5d7a52-3c1e-4f6a-9d28-71c0e4a9b3f6", false),
            ("Endstate locks 5e2f9c04-8a7b-4d13-b6e5-0f9d2c7a1e38", true),
            ("Endstate locks tomorrow", false),
            ("desk (locked)", false),
        ]
        .map(|(name, ends_well)| {
            let file = data.path().join(format!("{name}.endstate"));
            fs::write(&file, "age-encryption.org/v1\n").unwrap();
            let out = file.to_string_lossy();
            let mut run = runs.spawn(&mut engine(&["lock", "--out", &out])).unwrap();
            run.child.kill().unwrap();
            run.child.wait().unwrap();
            if ends_well {
                run.entry.ended_well();
            }
            file
        })
        .into_iter();

        end(runs, data.path());

        assert!(!saves.next().unwrap().exists());
        assert!(saves.all(|file| file.exists()));
    }

    #[test]
    fn a_locked_save_that_is_finished_too_late_for_its_place_goes() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let file = data
            .path()
            .join("Endstate locks 0b5d7a52-3c1e-4f6a-9d28-71c0e4a9b3f6.endstate");
        fs::write(&file, "age-encryption.org/v1\n").unwrap();
        let mut lock = engine(&["lock", "--out", &file.to_string_lossy()]);
        let Run { mut child, entry } = runs.spawn(&mut lock).unwrap();
        let run = std::thread::spawn(move || {
            child.wait().unwrap();
            entry.ended_well();
        });

        end(runs, data.path());

        run.join().unwrap();
        assert!(!file.exists());
    }

    #[test]
    fn the_captures_go_and_nothing_else_in_their_folder() {
        let data = tempfile::tempdir().unwrap();
        let captures = data.path().join("captures");
        fs::create_dir_all(captures.join("capture_folder")).unwrap();
        let file = |name: &str| {
            let path = captures.join(name);
            fs::write(&path, "readable").unwrap();
            path
        };
        let gone = [
            file("capture_2027-01-02.endstate"),
            file(".capture_2027-01-02.endstate.tmp-1"),
        ];
        let stays = [file("recovery-1.txt"), file("capture_folder/mine.txt")];
        #[cfg(unix)]
        std::os::unix::fs::symlink(&stays[0], captures.join("capture_link")).unwrap();

        runs().end_within(data.path(), Some(&captures), TO_END);
        runs().end_within(data.path(), Some(&data.path().join("missing")), TO_END);

        assert!(gone.iter().all(|file| !file.exists()));
        assert!(stays.iter().all(|file| file.exists()));
    }

    #[test]
    fn a_capture_waits_for_the_lock_that_reads_it_and_stays_for_an_upload() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let file = |name: &str| {
            let path = data.path().join(name);
            fs::write(&path, "readable").unwrap();
            (path.to_string_lossy().into_owned(), path)
        };
        let (locked, sent) = (file("capture_1.endstate"), file("capture_2.endstate"));
        let lock = start(runs, engine(&["lock", "--from", &locked.0]));
        let mut push = engine(&["backup", "push", "--profile", &sent.0]);
        let mut push = runs.spawn(&mut push).unwrap();

        runs.end_within(data.path(), Some(data.path()), Duration::from_secs(2));

        lock.join().unwrap();
        assert!(!locked.1.exists() && sent.1.exists());
        assert!(
            push.child.try_wait().unwrap().is_none(),
            "the upload goes on"
        );
        push.child.kill().unwrap();
        push.child.wait().unwrap();
    }

    #[test]
    fn a_capture_that_is_under_way_writes_no_file_any_more() {
        let data = tempfile::tempdir().unwrap();
        let runs = runs();
        let out = data.path().join("capture_1.endstate");
        let unfinished = data.path().join("new");
        fs::write(&unfinished, "readable").unwrap();
        let mut capture = engine(&["capture", "--out", &out.to_string_lossy()]);
        let mut capture = runs.spawn(&mut capture).unwrap();
        let started = Instant::now();

        runs.end_within(data.path(), Some(data.path()), TO_END);

        assert!(started.elapsed() < TO_END, "nothing waits for a capture");
        assert!(capture.child.try_wait().unwrap().is_none());
        // What the engine does at the end of a capture.
        assert!(fs::rename(&unfinished, &out).is_err());
        capture.child.kill().unwrap();
        capture.child.wait().unwrap();
    }
}
