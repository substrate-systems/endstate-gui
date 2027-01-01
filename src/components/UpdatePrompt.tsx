/**
 * UpdatePrompt — side-effect component that looks for a new version of Endstate
 * once. Mounted at the app root; renders nothing. The start screen shows what it
 * finds, and every screen how far it is after the press, see `lib/own-update.ts`. A check from the
 * settings also answers in a toast.
 *
 * Outside Tauri runtime (web preview, tests) this is a no-op — the plugin
 * modules are dynamically imported so the bundle still builds for web.
 */

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { isTauriRuntime, openExternal } from '../lib/tauri-bridge';
import { ownUpdateLine, ownUpdateNow, setOwnCheck, setOwnUpdate, type OwnUpdate, type OwnUpdateNow } from '../lib/own-update';
import { computerState, isAtWork } from '../lib/computer-state';
import { RELEASES_URL, updateSupport, type UpdateSupport } from '../lib/update-support';

type UpdaterModule = typeof import('@tauri-apps/plugin-updater');
type AvailableUpdate = NonNullable<Awaited<ReturnType<UpdaterModule['check']>>>;
type ProcessModule = typeof import('@tauri-apps/plugin-process');

// The only import of the updater plugin, and the gate sits in front of it: no launch check,
// manual check or install reaches the updater for a build that cannot take an update.
async function loadUpdater(): Promise<{ updater: UpdaterModule; support: Exclude<UpdateSupport, 'none'> } | null> {
  if (!isTauriRuntime()) return null;
  const support = await updateSupport();
  if (support === 'none') return null;
  try {
    return { updater: await import('@tauri-apps/plugin-updater'), support };
  } catch (err) {
    console.warn('[updater] plugin not available:', err);
    return null;
  }
}

async function loadProcess(): Promise<ProcessModule | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await import('@tauri-apps/plugin-process');
  } catch (err) {
    console.warn('[updater] process plugin not available:', err);
    return null;
  }
}

function openReleasePage(): void {
  void openExternal(RELEASES_URL).catch((openError) => console.error('[updater] could not open the release page:', openError));
}

const TOAST = 'endstate-update';

/** Says how far the new version is. The toast was about the one that was found, so it goes. */
function say(update: OwnUpdate, onPress: () => void = () => {}): void {
  if (update.at !== 'found') toast.dismiss(TOAST);
  setOwnUpdate({ update, onPress });
}

/** The person asked for the check in the settings, so the answer comes to them there too. */
function answer({ update, onPress }: OwnUpdateNow): void {
  const { text, press } = ownUpdateLine(update);
  toast(text, { id: TOAST, duration: Infinity, action: { label: press, onClick: onPress }, cancel: { label: 'Later', onClick: () => {} } });
}

/**
 * A press of the person, as the number of the work that had begun by then. Endstate starts again only as the answer to
 * it: a press counts for nothing when something was at work, and no more as soon as something began after it. The
 * result of that work is then on the screen, and no wait ends in a restart over it.
 */
type Press = number | null;
const pressNow = (): Press => (isAtWork() ? null : computerState().begun);
const isSpent = (press: Press): boolean => press !== computerState().begun;

async function downloadAndInstall(update: AvailableUpdate): Promise<void> {
  const press = pressNow();
  let of = 0;
  let done = 0;
  say({ at: 'downloading', done, of });

  // Download and install run as two steps so a failure to install, which the person can
  // work around by installing by hand, is told apart from a failure to download.
  try {
    await update.download((event) => {
      if (event.event === 'Started') of = event.data.contentLength ?? 0;
      else if (event.event === 'Progress') done += event.data.chunkLength;
      say({ at: 'downloading', done, of });
    });
  } catch (err) {
    console.error('[updater] download failed:', err);
    say({ at: 'not-downloaded' }, () => void downloadAndInstall(update));
    return;
  }

  await installAndRestart(update, press);
}

/** Installs what is downloaded. On Windows the installer ends the app at once, so the press has to count here already. */
async function installAndRestart(update: AvailableUpdate, press: Press): Promise<void> {
  if (isSpent(press)) {
    say({ at: 'here' }, () => void installAndRestart(update, pressNow()));
    return;
  }
  say({ at: 'installing' });
  try {
    await update.install();
  } catch (err) {
    // An AppImage that could not be rewritten after all, on a full disk for example, ends
    // here. The update is not retried: the person installs it.
    console.error('[updater] install failed:', err);
    say({ at: 'not-installed' }, openReleasePage);
    return;
  }

  await restart(press);
}

/** Starts the new version, which is in its place. Something may have begun while it went in. */
async function restart(press: Press): Promise<void> {
  const ownProcess = await loadProcess();
  if (isSpent(press)) {
    say({ at: 'here' }, () => void restart(pressNow()));
    return;
  }
  try {
    await ownProcess?.relaunch();
  } catch (err) {
    console.error('[updater] relaunch failed:', err);
    say({ at: 'installed' });
  }
}

export interface UpdateCheckOptions {
  /** Show "Checking…" / "Up to date" toasts. Defaults to false (silent). */
  manual?: boolean;
}

/**
 * Manually trigger an update check. Safe to call from anywhere.
 * No-op outside Tauri runtime.
 */
export async function runUpdateCheck(options: UpdateCheckOptions = {}): Promise<void> {
  const { manual = false } = options;

  if (!isTauriRuntime()) {
    if (manual) {
      toast.info('Updates are only available in the desktop app');
    }
    return;
  }

  // The screen says how far it is already.
  if (['downloading', 'here', 'installing'].includes(ownUpdateNow()?.update.at ?? '')) return;

  const loaded = await loadUpdater();
  if (!loaded) {
    if (manual) toast.error('Update check unavailable');
    return;
  }
  const { updater, support } = loaded;

  const checkingId = manual ? toast.loading('Checking for updates…') : null;

  try {
    const update = await updater.check();
    if (checkingId !== null) toast.dismiss(checkingId);
    setOwnCheck(update ? null : 'newest');

    if (update) {
      const installs = support === 'install';
      say({ at: 'found', version: update.version, installs }, installs ? () => void downloadAndInstall(update) : openReleasePage);
      if (manual) answer(ownUpdateNow()!);
    } else if (manual) {
      toast.success('Endstate is up to date');
    }
  } catch (err) {
    if (checkingId !== null) toast.dismiss(checkingId);
    setOwnCheck('failed');
    const msg = err instanceof Error ? err.message : String(err);
    if (manual) {
      toast.error('Update check failed', { description: msg });
    } else {
      console.warn('[updater] silent check failed:', msg);
    }
  }
}

export function UpdatePrompt(): null {
  const didCheck = useRef(false);

  useEffect(() => {
    if (didCheck.current) return;
    didCheck.current = true;
    void runUpdateCheck();
  }, []);

  return null;
}
