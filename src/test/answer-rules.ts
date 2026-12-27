/**
 * Where an answer of `apply` breaks the contract of the engine (`docs/contracts/cli-json-contract.md`, engine 2.39.0).
 * A stand-in that gives such an answer proves nothing: the app then works with something that no engine says.
 *
 * It says nothing about values that only a computer knows. `isWhole`: no `--only`, so the engine's list is complete.
 *
 * The browser specs run this function in the page as text, so it uses nothing from outside.
 */
export function brokenRules(answer: unknown, { isLook = false, isWhole = false }: { isLook?: boolean; isWhole?: boolean } = {}): string[] {
  interface Folder { targetInstanceId: string; restoreTarget?: string }
  interface Row { [field: string]: unknown; targetCandidates?: Array<{ id: string }>; sourceInstance?: { rawVersion: string }; savedVersions?: string[]; folderChoices?: Folder[]; unfilledFolders?: Folder[]; type?: string; module?: string; claimedModule?: string; captureId?: string; moduleId?: string; configSetId?: string; id?: string; entryCount?: number }
  const { restoreEntries, configResolutions, restoreModulesAvailable, settings, actions } = (answer ?? {}) as Record<string, Row[] | undefined>;
  const rows = restoreEntries ?? [];
  const sets = configResolutions ?? [];
  const listed = restoreModulesAvailable ?? [];
  const broken: string[] = [];
  const rule = (holds: boolean, text: string) => { if (!holds) broken.push(text); };
  const isId = (id: unknown) => typeof id === 'string' && /^[a-z0-9-]+\.[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id);

  const isSet = ({ type }: Row) => type === 'config-set';
  const names = (row: Row) => row.module ?? row.claimedModule;
  const plainRowsOf = (id: string | undefined) => rows.filter((row) => !isSet(row) && !!id && names(row) === id);

  for (const row of rows) {
    const what = `restoreEntries: ${JSON.stringify(row)}`;
    rule(typeof row.type === 'string' && row.type !== '', `${what} has no type`);
    rule(!(row.module && row.claimedModule), `${what} has both module and claimedModule`);
    if (names(row) !== undefined) rule(isId(names(row)), `${what} has a module that is no whole ID`);
    if (isSet(row)) {
      rule(!!row.captureId && !!row.configSetId && !!row.source, `${what} is a saved set without its captureId, configSetId or source`);
      rule(!!names(row), `${what} is a saved set of no module`);
      rule(row.target === undefined, `${what} is a saved set with a target`);
      rule(sets.some(({ captureId, moduleId }) => captureId === row.captureId && moduleId === names(row)), `${what} has no row in configResolutions`);
    } else {
      rule(row.captureId === undefined && row.configSetId === undefined, `${what} is no saved set and has the ID of one`);
    }
  }
  for (const set of sets) {
    const what = `configResolutions: ${set.moduleId} ${set.captureId}`;
    rule(isId(set.moduleId) && !!set.captureId && !!set.configSetId, `${what} has no moduleId, captureId or configSetId`);
    // Files that carry no version have such a row too, under a set that the engine names itself.
    const isPlain = set.configSetId === 'legacy';
    rule(isPlain === (set.resolution === 'legacy_unverified'), `${what} is called ${set.resolution}, and only the plain files of an app are not compared with its version`);
    if (isPlain) {
      // The engine writes them one by one and puts nothing back, so it stops before the first of them or not at all.
      rule(['planned', 'restored', 'skipped', 'failed', 'rollback_failed'].includes(set.status as string), `${what} ends as ${set.status}, and plain files are never put back in a run`);
      rule(!set.reason || ['skipped', 'failed'].includes(set.status as string), `${what} ends as ${set.status} with the reason ${set.reason}, and the engine has one only for files that it did not write`);
      rule(!['commit_failed', 'backup_failed', 'journal_intent_failed', 'journal_completion_failed', 'target_validation_failed'].includes(set.reason as string), `${what} has the reason ${set.reason} of a saved set`);
    }
    // "Versions and Folders of a Row".
    const isPlaced = ['planned', 'restored'].includes(set.status as string) || set.reason === 'already_up_to_date';
    const folders = [...set.folderChoices ?? [], ...set.unfilledFolders ?? []];
    rule(set.folderVersion === undefined || (isPlaced && set.folderVersion !== set.sourceInstance?.rawVersion), `${what} has the folderVersion ${set.folderVersion}, which only settings have that go into the folder of another version`);
    rule(set.installedWithoutFolder === undefined || (set.installedWithoutFolder === true && !!set.installedVersion), `${what} says that a version has no folder, and not which`);
    rule(set.savedVersions === undefined || set.savedVersions.length > 1, `${what} counts one saved version as several`);
    rule(set.reason !== 'other_version_chosen' || !!set.savedVersions, `${what} stays out for another saved version, and the save has none`);
    rule(folders.every((folder) => !!set.targetCandidates?.some(({ id }) => id === folder.targetInstanceId)), `${what} names a folder that is not in targetCandidates`);
    rule(folders.every((folder) => folder.restoreTarget === undefined || folder.restoreTarget === `${set.captureId}=${folder.targetInstanceId}`), `${what} has an option for another set or folder`);
    rule((set.folderChoices ?? []).every((folder) => !!folder.restoreTarget && !(isPlaced && folder.targetInstanceId === set.targetInstanceId)), `${what} offers a folder without its option, or the one that it goes into anyway`);
    rule(isPlain ? plainRowsOf(set.moduleId).length > 0 : rows.some((row) => isSet(row) && row.captureId === set.captureId), `${what} has no row in restoreEntries`);
  }
  for (const { id, displayName, entryCount } of listed) {
    rule(isId(id) && !!displayName, `restoreModulesAvailable: ${id} has no whole ID or no name`);
    rule(plainRowsOf(id).length > 0, `restoreModulesAvailable: ${id} has no file in restoreEntries, and the list never counts saved sets`);
    rule(entryCount === plainRowsOf(id).length, `restoreModulesAvailable: ${id} says ${entryCount} of ${plainRowsOf(id).length} files`);
  }
  if (isWhole) {
    for (const id of new Set(rows.filter((row) => !isSet(row)).map(names))) {
      if (id) rule(listed.some((one) => one.id === id), `restoreModulesAvailable: ${id} is missing`);
    }
  }
  for (const setting of settings ?? []) {
    rule(!!setting.id && typeof setting.appId === 'string' && isId(setting.moduleId), `settings: ${setting.id} has no id, appId or moduleId`);
  }
  if (isLook) {
    for (const [name, list] of Object.entries({ actions, settings, configResolutions, restoreEntries })) {
      rule((list ?? []).every((row) => typeof row.selected === 'boolean'), `${name}: a look says of each row whether the run has it`);
    }
  }
  return broken;
}
