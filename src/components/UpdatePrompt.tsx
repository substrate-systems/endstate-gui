/**
 * UpdatePrompt — side-effect component that looks for a new version of Endstate
 * once. Mounted at the app root; renders nothing. The start screen shows what it
 * finds, see `lib/own-update.ts`. A check from the settings also answers in a toast.
 *
 * Outside Tauri runtime (web preview, tests) this is a no-op — the plugin
 * modules are dynamically imported so the bundle still builds for web.
 */

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { isTauriRuntime, openExternal } from '../lib/tauri-bridge';
import { ownUpdateLine, ownUpdateNow, setOwnCheck, setOwnUpdate, type OwnUpdate } from '../lib/own-update';
import { mayLeave } from './leave-guard';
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
/** The person asked for the check in the settings, so the answer comes to them there too. */
let isAsked = false;

/** Says how far the new version is, on the start screen and, after a check that the person asked for, in a toast. */
function say(update: OwnUpdate, onPress: () => void = () => {}): void {
  setOwnUpdate({ update, onPress });
  if (!isAsked) return;
  const { text, warns, press } = ownUpdateLine(update);
  (warns ? toast.error : toast)(text, {
    id: TOAST,
    duration: Infinity,
    // An option that is left out keeps its value from the toast before.
    action: press ? { label: press, onClick: (event) => { event.preventDefault(); onPress(); } } : undefined,
    cancel: press ? { label: 'Later', onClick: () => { isAsked = false; } } : undefined,
  });
}

async function downloadAndInstall(update: AvailableUpdate): Promise<void> {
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

  await installAndRestart(update);
}

/** Installs what is downloaded. On Windows the installer ends the app at once, so the question comes before it. */
async function installAndRestart(update: AvailableUpdate): Promise<void> {
  if (!await mayLeave('restart')) {
    say({ at: 'found', version: update.version, installs: true }, () => void installAndRestart(update));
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

  try {
    await (await loadProcess())?.relaunch();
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

  const under = ownUpdateNow()?.update;
  if (under?.at === 'downloading' || under?.at === 'installing') {
    isAsked ||= manual;
    say(under);
    return;
  }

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
      isAsked = manual;
      const installs = support === 'install';
      say({ at: 'found', version: update.version, installs }, installs ? () => void downloadAndInstall(update) : openReleasePage);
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
