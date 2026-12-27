/**
 * `install-updates` of the fake engine, in the shapes of the engine's contract. A test chooses what
 * happens with `window.__ENDSTATE_E2E_UPDATES__`, and keeps the files of the app in
 * `window.__ENDSTATE_E2E_FILES__`. Without a choice the engine does not have the command.
 *
 * A scene says only what becomes of each app. The rest of the answer follows from the rules of the contract, and
 * `mock-updates.test.tsx` holds it to the engine's own samples.
 */

export const UPDATE_SCENES = [
  'work',
  // The first app needs a yes, the second one may need it. The first question gets a no, and the next one a yes.
  // The engine cannot tell whether the third app is open.
  'questions',
  // The first app is open. The last one fails.
  'trouble',
  'nothing',
  // Each update works after a restart of the computer, or only the first one. The package manager still shows
  // the old version and offers the update again, or it shows the new version and offers nothing.
  'restart', 'one_restart', 'one_restart_seen',
  // The same as the last one. Then there is a still newer version, or the scan does not have the app.
  'newer_after_restart', 'gone_after_restart',
  // Each app stays for another reason.
  'reasons',
  // The installer of the first app reports an error and does its work all the same. While the run waits for the second
  // one, another installer brings its new version.
  'error_after_work',
  // The windows of the first two apps are closed. The first one can have asked for a yes, and the other needs none.
  'closed_installer',
  // An installer that does not end: in this run, or one from before.
  'long_installer', 'installer_running',
  // Another run of Endstate updates an app that is not in this one, and this run waits for it.
  'waits_for_app',
  // The engine ends without an answer after the first app.
  'dies',
  // The same, after the first app got a no, and after one that needs a restart.
  'no_then_dies', 'restart_then_dies',
  // The save fails in each run, or only after the first run. The last app of a run can be tried again.
  'save_failed', 'second_save_failed',
  // The same, but only the first save fails, and the second one takes in what the first could not.
  'first_save_failed',
  'no_save',
  // A later engine has another word for the end of the first app.
  'later_word',
] as const;
export type UpdateScene = (typeof UPDATE_SCENES)[number];

type Row = Record<string, unknown>;

export function updateScene(): UpdateScene | undefined {
  const scene = typeof window === 'undefined' ? undefined : (window as any).__ENDSTATE_E2E_UPDATES__;
  return UPDATE_SCENES.includes(scene) ? scene : undefined;
}

/** What becomes of an app. */
export interface Fate {
  status: string;
  reason?: string;
  /** The version that the engine sees at the end, when it is not the one that the status says. The same version can have another text. */
  sees?: string;
  rebootRequired?: boolean;
  /** `null`: the engine cannot tell whether the app is open. */
  open?: boolean | null;
  permission?: string;
}

/** What a test says in place of a scene. */
export interface OwnRun {
  /** By the `ref` of the app. */
  fates: Record<string, Fate>;
  /** The same for the preview. Without it, the preview says that each app will be updated. */
  plan?: Record<string, Fate>;
  /** Why the save fails, or that there is none. */
  save?: 'none' | string;
  /** The apps that the save does not have. */
  lacks?: string[];
  /** Apps with another version than in the save: `source`, `ref`, `name`, `from` and `to`. */
  others?: Row[];
}
const fateOf = ({ fates, plan }: OwnRun, ref: string, dryRun: boolean): Fate =>
  (dryRun ? plan?.[ref] ?? { status: 'to_update', permission: fates[ref].permission, open: fates[ref].open } : fates[ref]);
const ownRun = (): OwnRun | undefined => (window as any).__ENDSTATE_E2E_RUN__;

/** The apps that a run of the fake engine updated, with their new version. */
export const updatedApps = (): Map<string, string> => ((window as any).__endstate_e2e_updated ??= new Map());

/** The versions that the save of a run of the fake engine took in. */
export const savedVersions = (): Map<string, string> => ((window as any).__endstate_e2e_saved ??= new Map());

/** The rows of `restartDue`, by the `ref` of the app. A test clears them when it starts the computer again. */
export const restartsDue = (): Map<string, Row> => ((window as any).__endstate_e2e_restarts ??= new Map());

/** The update that was cut off, for `scan`. The next one that starts ends it. */
export const cutOff = (): { row?: Row } => ((window as any).__endstate_e2e_cut_off ??= {});

/** With `window.__ENDSTATE_E2E_STEPS__`, each app waits for `window.__endstate_e2e_step()`. */
export const step = () => ((window as any).__ENDSTATE_E2E_STEPS__
  ? new Promise<void>((resolve) => { (window as any).__endstate_e2e_step = resolve; })
  : Promise.resolve());

const SINCE = '2025-01-01T13:00:00Z';
/** The error of each command that needs the package managers while an installer does not end. */
export const INSTALLER_RUNNING = {
  code: 'INSTALLER_RUNNING', message: 'Example Paint is still being updated.', remediation: 'A large app can take long. If Windows asks for permission or an installer shows a window, answer it there.',
  detail: { source: 'winget', ref: 'Example.Paint', name: 'Example Paint', since: SINCE },
};
/** How many questions of this window got a no, and how many of its runs wrote a save or tried to. */
const count = (name: 'noes' | 'saves') => ((window as any).__endstate_e2e_counts ??= { noes: 0, saves: 0 }) as Record<typeof name, number>;

/** Words of the contract, and one that a later engine may have. */
const REASONS: Array<[string, string]> = [
  ['failed', 'blocked_by_policy'], ['failed', 'disk_full'], ['skipped', 'version_changed'], ['failed', 'version_unchanged'], ['failed', 'a_new_word'], ['present', 'already_current'],
];

const permissionIn = (scene: UpdateScene, i: number) => (['no_then_dies', 'closed_installer'].includes(scene) && i === 0 ? 'needed' : scene === 'questions' && i < 2 ? ['needed', 'unknown'][i] : 'not_needed');

/** What becomes of an app in a scene. */
function fateIn(scene: UpdateScene, row: Row, i: number, apps: number, dryRun: boolean): Fate {
  const permission = permissionIn(scene, i);
  const open = scene === 'questions' && i === 2 ? null : false;
  const failed = (reason: string): Fate => ({ status: 'failed', reason, permission, open });
  if (scene === 'nothing' || (scene === 'trouble' && i === 0)) return { status: 'skipped', reason: 'app_open', open: true };
  if (dryRun) return { status: 'to_update', permission, open };
  if (scene === 'reasons' && i < REASONS.length) return { status: REASONS[i][0], reason: REASONS[i][1], open };
  if (scene === 'no_then_dies' || (scene === 'questions' && permission === 'needed' && count('noes').noes === 0)) {
    if (scene === 'questions') count('noes').noes++;
    return { status: 'skipped', reason: 'cancelled_by_user', permission, open };
  }
  const triesAgain = (scene === 'second_save_failed' || scene === 'first_save_failed') && count('saves').saves === 0;
  if ((scene === 'trouble' || triesAgain) && i === apps - 1) return failed('unreachable');
  if (scene === 'error_after_work' && i < 2) return { ...failed(['update_failed', 'installer_busy'][i]), sees: String(row.available) };
  if (scene === 'closed_installer' && i < 2) return { status: 'skipped', reason: ['closed_or_not_allowed', 'installer_closed'][i], permission, open };
  if (scene === 'later_word' && i === 0) return { status: 'put_in_line' };
  const rebootRequired = scene === 'restart' || (i === 0 && ['one_restart', 'one_restart_seen', 'newer_after_restart', 'gone_after_restart', 'restart_then_dies'].includes(scene));
  const seesOld = scene === 'restart' || scene === 'one_restart' || scene === 'restart_then_dies';
  return { status: 'updated', permission, open, ...(rebootRequired && { rebootRequired, ...(seesOld && { sees: String(row.version) }) }) };
}

/** Whether the engine starts the update. What it knows before is no reason to ask or to begin. */
const isTried = ({ status, reason = '' }: Fate): boolean =>
  !['present', 'not_started'].includes(status) && !['held_in_save', 'held_by_package_manager', 'app_open', 'version_changed', 'reboot_required', 'not_installed', 'update_by_hand', 'version_not_read'].includes(reason);
/** First the apps that the system asks about, so that the person can go away after the last question. */
const orderOf = ({ permission = 'not_needed' }: Fate): number => ['needed', 'unknown', 'not_needed'].indexOf(permission);

const CAN_RETRY = [
  'cancelled_by_user', 'installer_closed', 'closed_or_not_allowed', 'app_open', 'unreachable', 'disk_full', 'installer_busy', 'reboot_required', 'version_not_read', 'version_unchanged', 'update_failed',
];

/** Two texts can be one version. Only the engine compares them: the app takes its word for it. */
const isSameVersion = (one: unknown, other: unknown): boolean => String(one).replace(/(\.0)+$/, '') === String(other).replace(/(\.0)+$/, '');

/** The sentence of the engine about an app. */
function messageOf({ status, reason, open, installedVersion, newVersionPresent }: Row, name: unknown): string | undefined {
  const still = installedVersion ? ` The app is still on version ${installedVersion}.` : '';
  if (status === 'to_update') return open === undefined ? `Endstate cannot tell whether ${name} is open. Save your work and close it first.` : undefined;
  if (status === 'updated') return open ? `${name} is open. It uses the new version after you close it and open it again.` : undefined;
  if (newVersionPresent && status !== 'present') return `The update of ${name} reported an error, and version ${installedVersion} is there. Check that the app works.`;
  switch (reason) {
    case 'installer_closed': return `${name} was not updated: its installer was closed or stopped.${still}`;
    case 'closed_or_not_allowed': return `${name} was not updated: its installer was closed, or permission was not given.${still}`;
    case 'version_not_read': return `Endstate could not read which version of ${name} is installed, so it started nothing.`;
    case 'installer_busy': return `Another installation is running, so ${name} was not updated.${still}`;
    case 'cancelled_by_user': return `Windows did not get your yes. The app stays on version ${installedVersion}.`;
    case 'app_open': return `${name} is open. Close it, then try again.`;
    case 'unreachable': return `The source of ${name} did not answer. Check the connection to the internet, then try again.${still}`;
    case 'blocked_by_policy': return `A rule of your organisation does not allow the update of ${name}.${still}`;
    case 'disk_full': return `The disk has too little space for the update of ${name}.${still}`;
    case 'reboot_required': return `${name} waits for a restart. Choose Restart in Windows; switching off and on is not enough.`;
    case 'version_unchanged': return `The update of ${name} ended without an error, and there is no new version.${still}`;
    case 'update_failed': return `The update of ${name} did not work.${still}`;
    default: return undefined;
  }
}

/** The row of an app in the answer, without what the save has. */
function rowOf(row: Row, { status, reason, sees, rebootRequired, open = false, permission = 'not_needed' }: Fate, dryRun: boolean): Row {
  const installedVersion = dryRun || reason === 'version_not_read' ? undefined : sees ?? (['updated', 'present'].includes(status) ? row.available ?? row.version : row.version);
  // An app that is up to date already has the new version too.
  const newVersionPresent = !dryRun && status !== 'updated' && (status === 'present' || (installedVersion !== undefined && !isSameVersion(installedVersion, row.version)));
  const about = {
    source: row.source, ref: row.ref, name: row.name, version: row.version, available: row.available,
    ...(row.source === 'flatpak' && { newest: true }),
    installedVersion, status, reason, permission,
    ...(open !== null && { open }),
    ...(rebootRequired && { rebootRequired }),
    ...(newVersionPresent && { newVersionPresent }),
    canRetry: !newVersionPresent && (status === 'not_started' || CAN_RETRY.includes(reason ?? '')),
  };
  return { ...about, message: messageOf(about, row.name) };
}

/** What the save of a run makes of its rows. `others` are apps with another version than in the save. */
function intoSave(rows: Row[], fails: string | undefined, lacks: string[], others: Row[]): Row {
  if (fails === 'none') return { apps: rows, save: { status: 'no_save' } };
  const versionIn = (row: Row) => (lacks.includes(String(row.ref)) ? undefined : savedVersions().get(String(row.ref)) ?? row.version);
  const isOld = (row: Row) => row.installedVersion !== undefined && versionIn(row) !== undefined && !isSameVersion(versionIn(row), row.installedVersion);
  const left = others.filter((other) => !rows.some((row) => row.ref === other.ref) && savedVersions().get(String(other.ref)) !== other.to);
  const status = !rows.some(isOld) && left.length === 0 ? 'nothing_to_save' : fails ? 'failed' : 'saved';
  if (status === 'saved') {
    for (const row of rows.filter(isOld)) savedVersions().set(String(row.ref), String(row.installedVersion));
    for (const other of left) savedVersions().set(String(other.ref), String(other.to));
  }
  return {
    apps: rows.map((row) => (row.installedVersion === undefined ? row : { ...row, inSave: versionIn(row) !== undefined && isSameVersion(versionIn(row), row.installedVersion) })),
    alsoChanged: status === 'saved' ? left.map(({ source, ref, name, from, to }) => ({ source, ref, name, from, to })) : [],
    save: { status, ...(status === 'saved' && { id: 'example' }), ...(status === 'failed' && { reason: fails }) },
  };
}

/** The changes of `scan` that a run brings into the save too: the ones that no person has to answer first. */
const movedIn = (apps: Row[]): Row[] => apps.flatMap(({ source, ref, name, change, saved, version }) =>
  (change === 'moved' ? [{ source, ref, name, from: (saved as Row).version, to: version }] : []));

/** `apps` are the rows of `scan`. The data of the answer, or an error, or nothing when the engine dies. */
export async function installUpdates(args: string[], apps: Row[], onEvent: (event: unknown) => void): Promise<{ data?: Row; error?: Row } | null> {
  const scene = updateScene()!;
  const own = ownRun();
  const valueOf = (option: string) => args[args.indexOf(option) + 1];
  const files = (window as any).__ENDSTATE_E2E_FILES__ as Record<string, string>;
  const dryRun = args.includes('--dry-run');
  // The file has the row of `updates`, and that row has no name yet.
  const only = args.includes('--only') ? valueOf('--only').split(',') : undefined;
  const asked = (JSON.parse(files[valueOf('--from')]).updates as Row[]).filter((row) => only?.includes(`${row.source}:${row.ref}`) ?? true).map((row): Row => ({ ...row, name: row.name ?? apps.find((app) => app.ref === row.ref)?.name }));
  const send = (event: Row) => onEvent({ version: 1, runId: 'install-updates-example', timestamp: new Date().toISOString(), ...event });
  const about = (row: Row) => ({ id: row.ref, driver: row.source });

  if (scene === 'installer_running') return { error: INSTALLER_RUNNING };

  // The fate of each app, in the order of the run: first those that the system asks about.
  const plan = asked.map((row, i) => {
    const due = restartsDue().get(String(row.ref));
    const fate: Fate = due && !due.reason ? { status: 'failed', reason: 'reboot_required', open: null }
      : own ? fateOf(own, String(row.ref), dryRun) : fateIn(scene, row, i, asked.length, dryRun);
    return { row, fate, ask: undefined as Row | undefined };
  }).sort((a, b) => orderOf(a.fate) - orderOf(b.fate));
  const asks = plan.filter(({ fate }) => isTried(fate) && orderOf(fate) < 2).map((one, i) => {
    const certain = one.row.source === 'chocolatey' || (!own && one.fate.permission === 'needed');
    return (one.ask = { number: i + 1, certain, apps: [{ source: one.row.source, ref: one.row.ref }] } as Row);
  });

  send({ event: 'phase', phase: 'install-updates' });
  const rows: Row[] = [];
  let stopped = false;
  if (scene === 'waits_for_app' && !dryRun) {
    send({ event: 'waiting', for: 'package-managers', since: SINCE, items: [{ id: 'Example.HarbourChat', driver: 'winget' }] });
    await step();
  }
  for (const [i, { row, fate: planned, ask }] of plan.entries()) {
    const ref = String(row.ref);
    stopped ||= !dryRun && valueOf('--stop-file') in files;
    const fate: Fate = stopped ? { ...planned, status: 'not_started', reason: 'stopped', sees: undefined, rebootRequired: undefined } : planned;
    const answer: Row = { ...rowOf(row, fate, dryRun), ask: ask?.number };
    if (!dryRun && !stopped && isTried(fate)) {
      if (ask) send({ event: 'waiting', for: 'permission', ask: ask.number, items: [about(row)] });
      send({ event: 'item', ...about(row), status: 'updating', reason: '', name: row.name });
      cutOff().row = undefined;
      if (scene === 'long_installer' && i === 0) send({ event: 'waiting', for: 'installer', since: SINCE, items: [about(row)] });
      await step();
      if (ask) ask.answer = fate.reason === 'cancelled_by_user' ? 'refused' : fate.permission === 'needed' && fate.reason !== 'closed_or_not_allowed' ? 'given' : 'unknown';
    }
    rows.push(answer);
    const { rebootRequired } = fate;
    send({ event: 'item', ...about(row), status: fate.status, reason: fate.reason ?? '', name: row.name, message: answer.message, ...(!dryRun && rebootRequired && { rebootRequired }), ...(answer.newVersionPresent === true && { newVersionPresent: true }) });
    if (answer.installedVersion !== undefined && !isSameVersion(answer.installedVersion, row.version)) updatedApps().set(ref, String(answer.installedVersion));
    if (rebootRequired) restartsDue().set(ref, { source: row.source, ref, name: row.name, since: new Date().toISOString() });
    if (!dryRun && ['dies', 'no_then_dies', 'restart_then_dies'].includes(scene)) return null;
  }

  const number = (status: string) => rows.filter((app) => app.status === status).length;
  const saves = count('saves');
  const fails = own ? own.save : scene === 'no_save' ? 'none'
    : scene === 'save_failed' || (scene === 'second_save_failed' && saves.saves > 0) || (scene === 'first_save_failed' && saves.saves === 0) ? 'write_failed' : undefined;
  if (!dryRun) saves.saves++;
  send({
    event: 'summary', phase: 'install-updates', total: rows.length, success: number(dryRun ? 'to_update' : 'updated') + number('present'),
    skipped: number('skipped') + number('not_started'), failed: number('failed'),
  });
  const lacks = own ? own.lacks ?? [] : apps.filter((app) => app.change === 'new' || app.change === 'left_out').map((app) => String(app.ref));
  return {
    data: {
      dryRun, stopped, permission: { asks },
      summary: {
        total: rows.length, toUpdate: number('to_update'), updated: number('updated'), present: number('present'),
        skipped: number('skipped'), failed: number('failed'), notStarted: number('not_started'),
      },
      apps: rows,
      ...(dryRun ? fails === 'none' && { save: { status: 'no_save' } } : intoSave(rows, fails, lacks, own ? own.others ?? [] : movedIn(apps))),
    },
  };
}
