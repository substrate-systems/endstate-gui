/**
 * The fake engine's answers to `scan`, `updates` and `schedule status`, for the browser tests of the
 * screen "Manage this computer". Every app is invented. The shapes are those of the engine's contract:
 * `mock-manage.test.ts` holds each scene to the parser that reads the real answers.
 *
 * Choose a scene with `window.__ENDSTATE_E2E_MANAGE__`. Without one, the fake engine knows no `scan`.
 */

import type { AppChange } from '../lib/manage-answer';
import { saves, saveScene, scheduleOfSaves, sinceTheSave } from './mock-saves';
import { cutOff, installUpdates, INSTALLER_RUNNING, restartsDue, savedVersions, step, updatedApps, updateScene } from './mock-updates';

export const MANAGE_SCENES = [
  'usual', 'few', 'one', 'none', 'many', 'up_to_date', 'nothing_changed', 'long_names',
  // The answer waits for the test, which can look at the screen meanwhile.
  // `waits_for_app`: the event names the app that another run updates.
  'scanning', 'checking', 'waiting', 'waits_for_app',
  // Something was not read.
  'source_fails', 'updates_fail', 'no_updates_command', 'scan_fails', 'other_shape', 'save_unreadable',
  'other_computer', 'older_save', 'system_packages', 'odd_rows', 'package_managers',
  // Winget does not say for certain which version one of the updates has, or the only one.
  'unread_version', 'only_unread_version', 'unread_versions',
  // One app is there twice, and has an update.
  'twice',
  // Endstate was closed after an update that needs a restart, or nobody can say when the computer started.
  'restart_due', 'restart_unsure',
  // The computer switched off while an app was updated.
  'cut_off',
  // The installer of an app runs for so long that the engine reads nothing.
  'installer_in_the_way',
  // The daily check.
  'appimage', 'check_failed', 'check_found',
] as const;
export type ManageScene = (typeof MANAGE_SCENES)[number];

const ICONS = [
  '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',
].map((data) => `data:image/png;base64,${data}`);

const FIRST = ['Amber', 'Birch', 'Cedar', 'Dune', 'Ember', 'Fjord', 'Grove', 'Harbour', 'Iris', 'Juniper', 'Kite', 'Lagoon', 'Meadow', 'Nimbus', 'Opal', 'Pebble', 'Quartz', 'Ripple', 'Sable', 'Thistle'];
const SECOND = ['Notes', 'Mixer', 'Paint', 'Chat', 'Maps', 'Player', 'Reader', 'Terminal', 'Vault', 'Studio', 'Mail', 'Backup', 'Camera', 'Sheets', 'Draw', 'Recorder', 'Browser', 'Calendar', 'Archive', 'Toolkit'];

type Row = Record<string, unknown>;

interface Parts {
  apps: Row[];
  compared: boolean;
  changes?: { savedAt: string; sameComputer?: boolean };
  updates: Row[];
  notChecked: Row[];
}

function source(i: number): string {
  return i % 11 === 4 ? 'chocolatey' : i % 13 === 6 ? 'msstore' : 'winget';
}

/** `count` apps with a bit of everything. The same number gives the same apps. */
function computer(count: number, compared: boolean): Parts {
  const parts: Parts = { compared, apps: [], updates: [], notChecked: [] };
  const add = (app: Row, change: AppChange, more: Row = {}) => parts.apps.push(compared ? { ...app, change, ...more } : app);
  for (let i = 0; i < count; i++) {
    const name = `${FIRST[(i * 7) % 20]} ${SECOND[(i * 3 + Math.floor(i / 20)) % 20]}`;
    const app: Row = { source: source(i), ref: `Example.${name.replace(' ', '')}`, name, version: `${1 + (i % 9)}.${i % 7}.0`, installed: true };
    if (i % 4 !== 3) app.maker = `${FIRST[(i * 3) % 20]} Software`;
    if (i % 3 !== 2) app.icon = ICONS[i % ICONS.length];
    const saved = { id: `example-${i}`, version: app.version };
    if (i % 25 === 8) add(app, 'moved', { direction: 'newer', saved: { ...saved, version: '0.9.4' } });
    else if (i % 40 === 11) add(app, 'new');
    else if (i % 30 === 13) add({ ...app, source: 'uninstall_list', group: 'manual' }, 'same', { saved });
    else if (i % 50 === 17) add(app, 'left_out');
    else if (i % 35 === 19) add(app, 'not_checked', { reason: 'other_source', saved });
    else add(app, 'same', { saved });
    if (app.source === 'msstore' || i % 30 === 13) continue;
    const { source: from, ref, version } = app;
    if (i % 9 === 1) parts.updates.push({ source: from, ref, name, version, available: `${10 + (i % 5)}.0`, ...(i % 45 === 10 ? { held: true } : {}) });
    else if (i % 28 === 21) parts.notChecked.push({ source: from, ref, name, reason: i % 56 === 21 ? 'no_version' : 'not_offered' });
  }
  if (compared && count > 5) {
    const gone: Row = { source: 'winget', ref: 'Example.WillowClock', name: 'Willow Clock', maker: 'Willow Software', installed: false };
    add(gone, 'gone', { saved: { id: 'example-gone', version: '3.1' } });
  }
  return parts;
}

function answers(parts: Parts, sources: Row[] = SOURCES) {
  const count = (change: AppChange) => parts.apps.filter((app) => app.change === change).length;
  return {
    scan: {
      apps: parts.apps,
      ...(parts.compared ? {
        changes: {
          ...(parts.changes ?? { savedAt: '2025-01-01T09:00:00Z', sameComputer: true }),
          counts: { gone: count('gone'), new: count('new'), moved: count('moved'), same: count('same'), leftOut: count('left_out'), notChecked: count('not_checked') },
        },
      } : {}),
      sources: [
        { source: 'winget', status: 'succeeded' }, { source: 'msstore', status: 'succeeded' },
        { source: 'chocolatey', status: 'succeeded' }, { source: 'uninstall_list', status: 'succeeded' },
      ] as Row[],
    } as Row,
    updates: {
      checkedAt: new Date().toISOString(),
      count: parts.updates.filter((update) => !update.held && !update.neededByEndstate && !update.reason).length,
      updates: parts.updates,
      notChecked: parts.notChecked,
      sources,
    } as Row,
  };
}

const SOURCES: Row[] = [
  { source: 'winget', status: 'succeeded' }, { source: 'msstore', status: 'not_checked' }, { source: 'chocolatey', status: 'succeeded' },
];

const quiet = (parts: Parts): Parts => ({
  compared: parts.compared,
  apps: parts.apps.filter((app) => app.source === 'winget' && app.change !== 'gone')
    .map((app) => (app.change ? { ...app, change: 'same', direction: undefined, reason: undefined } : app)),
  updates: [], notChecked: [],
});

function withUnreadVersion(parts: Parts, count = 1): Parts {
  const free = parts.updates.filter((row) => !row.held && !row.neededByEndstate).slice(0, count);
  return { ...parts, updates: parts.updates.map((row) => (free.includes(row) ? { ...row, available: undefined, reason: 'new_version_unknown' } : row)) };
}

function unchecked(parts: Parts, reason: string): Parts {
  return { ...parts, apps: parts.apps.map((app) => (app.change && app.change !== 'gone' ? { ...app, change: 'not_checked', direction: undefined, reason } : app)) };
}

/** What `scan` and `updates` say in a scene. `compared` is whether the GUI gave a save. */
export function manageAnswers(scene: ManageScene, compared: boolean): { scan: Row; updates: Row } {
  const usual = () => answers(computer(108, compared));
  switch (scene) {
    case 'few': return answers(computer(11, compared));
    case 'unread_version': return answers(withUnreadVersion(computer(108, compared)));
    case 'unread_versions': return answers(withUnreadVersion(computer(108, compared), 5));
    case 'only_unread_version': return answers(withUnreadVersion(computer(11, compared)));
    case 'twice': {
      const parts = computer(11, compared);
      const row = parts.updates.find((one) => !one.held && !one.neededByEndstate)!;
      const app = parts.apps.find((one) => one.ref === row.ref)!;
      return answers({ ...parts, apps: [...parts.apps, { ...app, version: '0.9' }], updates: [row] });
    }
    case 'one': return answers(quiet(computer(1, compared)));
    case 'none': return answers({ compared, apps: [], updates: [], notChecked: [] });
    case 'many': return answers(computer(400, compared));
    case 'up_to_date': return answers(quiet(computer(40, compared)), [{ source: 'winget', status: 'succeeded' }]);
    case 'nothing_changed': {
      const parts = quiet(computer(20, compared));
      return answers({ ...parts, apps: [...unchecked({ ...parts, apps: parts.apps.slice(0, 4) }, 'no_version').apps, ...parts.apps.slice(4)] });
    }
    case 'long_names': {
      const parts = computer(14, compared);
      parts.apps[0] = {
        ...parts.apps[0], name: 'Example Professional Photo and Video Studio for Large Families, Second Edition (64-bit)',
        maker: 'The Very Long Name of an Invented Company for Household Software and Services',
        version: '2031.5.4.1002-preview.7+build.20310504',
      };
      parts.apps[1] = { ...parts.apps[1], name: 'Exampleappwithaverylongnamethathasnospaceinitatall' };
      return answers(parts);
    }
    case 'source_fails': {
      const parts = computer(108, compared);
      const answer = answers(
        { ...parts, updates: parts.updates.filter((row) => row.source !== 'winget'), notChecked: parts.notChecked.filter((row) => row.source !== 'winget') },
        [{ source: 'winget', status: 'failed', reason: 'unreachable' }, { source: 'msstore', status: 'not_checked' }, { source: 'chocolatey', status: 'succeeded' }],
      );
      return answer;
    }
    case 'other_computer': return answers({ ...unchecked(computer(30, compared), 'other_computer'), changes: { savedAt: '2025-01-01T09:00:00Z', sameComputer: false } });
    case 'older_save': return answers({ ...unchecked(quiet(computer(30, compared)), 'older_save'), changes: { savedAt: '2025-01-01T09:00:00Z' } });
    case 'system_packages': {
      const parts = computer(24, compared);
      const linux = (row: Row) => ({ ...row, source: row.source === 'winget' ? 'flatpak' : 'dnf' });
      const answer = answers(
        { compared, apps: parts.apps.map(linux), updates: parts.updates.map(linux).filter((row) => row.source === 'flatpak'), notChecked: [] },
        [{ source: 'flatpak', status: 'succeeded' }, { source: 'dnf', status: 'not_checked' }],
      );
      answer.scan.sources = [{ source: 'flatpak', status: 'succeeded' }, { source: 'dnf', status: 'succeeded' }];
      answer.scan.systemPackages = 12;
      return answer;
    }
    // An engine that renamed its list. Nothing may read as "no apps".
    case 'other_shape': {
      const answer = usual();
      return { ...answer, scan: { ...answer.scan, apps: undefined, programs: answer.scan.apps } };
    }
    case 'odd_rows': {
      const parts = quiet(computer(12, compared));
      const answer = answers(parts, [{ source: 'winget', status: 'succeeded' }]);
      Object.assign((answer.scan.apps as Row[])[0], { source: '', ...(compared && { change: 'renamed' }) });
      return answer;
    }
    case 'package_managers': {
      const parts = quiet(computer(12, compared));
      const same = compared ? { change: 'same' } : {};
      parts.apps.push(
        { source: 'winget', ref: 'Microsoft.AppInstaller', name: 'App Installer', version: '1.2', installed: true, neededByEndstate: true, ...same },
        { source: 'chocolatey', ref: 'chocolatey', name: 'Chocolatey', version: '2.0', installed: true, neededByEndstate: true, ...same },
      );
      parts.updates = [{ source: 'chocolatey', ref: 'chocolatey', version: '2.0', available: '2.1', neededByEndstate: true }];
      return answers(parts, [{ source: 'winget', status: 'succeeded' }, { source: 'chocolatey', status: 'succeeded' }]);
    }
    default: return usual();
  }
}

/** Another run of Endstate updated the first app that can be updated. */
function earlierRun(scene: ManageScene) {
  if ((window as any).__endstate_e2e_earlier || !['restart_due', 'restart_unsure', 'cut_off'].includes(scene)) return;
  (window as any).__endstate_e2e_earlier = true;
  const { source, ref, name } = (manageAnswers(scene, false).updates.updates as Row[]).find((row) => !row.held)!;
  const row = { source, ref, name, since: '2025-01-01T13:00:00Z' };
  if (scene === 'cut_off') cutOff().row = row;
  else restartsDue().set(String(ref), scene === 'restart_unsure' ? { ...row, reason: 'start_time_unknown' } : row);
}

/** The same answers after a run of `install-updates`. */
function afterUpdates({ scan, updates }: ReturnType<typeof manageAnswers>) {
  const done = updatedApps();
  const [first] = done.keys();
  const [newer, gone] = [updateScene() === 'newer_after_restart', updateScene() === 'gone_after_restart'];
  const left = (updates.updates as Row[]).filter((row) => !done.has(String(row.ref)) || (newer && row.ref === first))
    .map((row) => (newer && row.ref === first ? { ...row, version: done.get(first), available: '40.0' } : row));
  const now = (app: Row): Row => {
    if (gone && app.ref === first) return { ...app, installed: false, version: undefined, change: app.change && 'gone', saved: app.change && { ...(app.saved as Row | undefined ?? { id: 'example-new' }), version: savedVersions().get(String(app.ref)) ?? app.version } };
    const saved = savedVersions().get(String(app.ref));
    const version = done.get(String(app.ref)) ?? (saved && app.version);
    if (!version) return app;
    if (!app.change) return { ...app, version };
    // The save has the old version until a run or a person puts the new one in.
    return saved === version
      ? { ...app, version, change: 'same', direction: undefined, saved: undefined }
      : { ...app, version, change: 'moved', direction: 'newer', saved: { ...(app.saved as Row | undefined ?? { id: 'example-new' }), version: app.version } };
  };
  return {
    scan: { ...scan, ...(scan.apps ? { apps: (scan.apps as Row[]).map(now) } : {}), restartDue: [...restartsDue().values()], ...(cutOff().row && { interrupted: cutOff().row }) },
    updates: { ...updates, updates: left, count: left.filter((row) => !row.held && !row.neededByEndstate && !row.reason).length },
  };
}

function scanned(scene: ManageScene, compared: boolean): Row {
  const { scan } = afterUpdates(manageAnswers(scene, compared));
  return compared ? { ...scan, apps: sinceTheSave(scan.apps as Row[]) } : scan;
}

/** Holds an answer back until the test calls `window.__endstate_e2e_release()`. */
const untilReleased = () => new Promise<void>((resolve) => { (window as any).__endstate_e2e_release = resolve; });
const WAITING = { version: 1, runId: 'updates-example', timestamp: '2025-01-01T00:00:00Z', event: 'waiting', for: 'package-managers' };

function currentScene(): ManageScene | undefined {
  const scene = typeof window === 'undefined' ? undefined : (window as any).__ENDSTATE_E2E_MANAGE__;
  return MANAGE_SCENES.includes(scene) ? scene : undefined;
}

function envelope(command: string, data: unknown, error: unknown = null) {
  return { schemaVersion: '1.0', cliVersion: '0.0.0', command, timestampUtc: '2025-01-01T00:00:00Z', success: !error, data, error };
}

/** The envelope for a command that a scene knows, or undefined so that the usual fake engine answers. */
export async function manageCommand(command: string, args: string[], onEvent?: (event: unknown) => void): Promise<ReturnType<typeof envelope> | null | undefined> {
  const scene = currentScene();
  if (!scene) return undefined;
  const compared = command === 'scan' && args.includes('--manifest');
  earlierRun(scene);
  switch (command) {
    case 'capabilities':
      return envelope(command, {
        supportedSchemaVersions: { min: '1.0', max: '1.0' }, platform: { os: 'windows', drivers: ['winget', 'chocolatey'] },
        features: {
          // What Save and Set up need of an engine, so that all three doors open.
          profileInspection: true, captureNames: true, restoreFilter: { manifestEntries: '_manifest' },
          schedule: {
            supported: true, autoPush: false, bundleManifestSupported: false,
            registration: scene === 'appimage' ? { supported: false, reason: 'EPHEMERAL_EXECUTABLE' } : { supported: true },
          },
        },
        commands: {
          capture: { supported: true, flags: [] }, plan: { supported: true, flags: ['--only', '--restore-filter', '--show-left-out'] },
          apply: { supported: true, flags: ['--dry-run', '--enable-restore', '--only', '--restore-filter', '--show-left-out', '--expect-manifest-hash'] }, verify: { supported: true, flags: [] }, report: { supported: true, flags: [] },
          scan: { supported: true, flags: ['--manifest', '--json', '--events'] },
          ...(saveScene() ? { saves: { supported: true, flags: ['--from', '--local-only', '--by-hand', '--id', '--to', '--dry-run', '--json', '--events'] }, schedule: { supported: true, flags: ['--save-changes'] } } : {}),
          ...(updateScene() ? { 'install-updates': { supported: true, flags: ['--from', '--only', '--dry-run', '--stop-file', '--json', '--events'] } } : {}),
          ...(scene === 'no_updates_command' ? {} : { updates: { supported: true, flags: ['--json', '--events'] } }),
        },
      });
    case 'schedule':
      if (args[0] === 'set') return envelope(command, scheduleOfSaves(args));
      return envelope(command, {
        registration: { supported: scene !== 'appimage' },
        enabled: scene === 'check_failed' || scene === 'check_found' || args[0] === 'enable', autoPush: true, manifest: '', interval: 'daily', time: '09:00', taskName: 'example',
        ...scheduleOfSaves(args),
        ...(scene === 'check_failed' ? {
          pendingUpload: { pending: true, count: 1, lastOutcome: 'auth_required' },
          lastRun: { schemaVersion: '1.0', runId: 'run-1', timestampUtc: '2025-01-02T09:00:00Z', status: 'failed', error: { code: 'INTERNAL_ERROR', message: 'Example' } },
        } : scene === 'check_found' ? {
          pendingUpload: { pending: true, count: 1, lastOutcome: 'auth_required' },
          lastRun: { schemaVersion: '1.0', runId: 'run-1', timestampUtc: '2025-01-02T09:00:00Z', status: 'completed', verify: { summary: { total: 40, pass: 37, fail: 3 }, drifted: ['a', 'b', 'c'].map((id) => ({ id, status: 'fail', reason: 'missing' })) } },
        } : { pendingUpload: { pending: false, count: 0 } }),
      });
    case 'scan':
      if (scene === 'scanning') {
        // Windows names the programs of its uninstall list before the package managers answer.
        for (const { name, icon } of (scanned(scene, compared).apps as Row[]).slice(0, 64)) onEvent?.({ version: 1, runId: 'scan-1', timestamp: '2025-01-02T09:00:00Z', event: 'installed-app', name, icon });
        await untilReleased();
      }
      if (scene === 'installer_in_the_way') return envelope(command, null, INSTALLER_RUNNING);
      if (scene === 'scan_fails') return envelope(command, null, { code: 'INTERNAL_ERROR', message: 'The list of installed apps could not be read.' });
      if (scene === 'save_unreadable' && compared) return envelope(command, null, { code: 'MANIFEST_NOT_FOUND', message: 'The saved setup was not found.' });
      return envelope(command, scanned(scene, compared));
    case 'updates':
      if (scene === 'waiting') onEvent?.(WAITING);
      if (scene === 'waits_for_app') onEvent?.({ ...WAITING, since: '2025-01-01T13:00:00Z', items: [{ id: 'Example.CedarNotes', driver: 'winget' }] });
      if (['checking', 'waiting', 'waits_for_app'].includes(scene)) await untilReleased();
      if (scene === 'updates_fail') return envelope(command, null, { code: 'INTERNAL_ERROR', message: 'The package managers could not be asked.' });
      return envelope(command, afterUpdates(manageAnswers(scene, false)).updates);
    case 'capture':
      if (!saveScene()) return undefined;
      // A look without some apps does not have them.
      return envelope(command, {
        outputPath: 'C:/cache/capture.endstate', outputFormat: 'zip', modulesWithoutApp: [],
        appsIncluded: ['Example Notes', 'Example Paint'].map((name) => {
          const id = name.toLowerCase().replace(' ', '-');
          return { id, name, source: 'winget', excludeId: `winget:${id}`, names: [`winget:${id}`], moduleIds: [] };
        }).filter(({ excludeId }) => !args.some((arg) => arg.split(',').includes(excludeId))),
      });
    case 'saves': {
      if (!saveScene()) return undefined;
      const { data = null, error = null } = await saves(args, scanned(scene, true).apps as Row[], step);
      return envelope(command, data, error);
    }
    case 'install-updates': {
      const answer = await installUpdates(args, scanned(scene, true).apps as Row[], (event) => onEvent?.(event));
      return answer ? envelope(command, answer.data ?? null, answer.error ?? null) : null;
    }
    default:
      return undefined;
  }
}
