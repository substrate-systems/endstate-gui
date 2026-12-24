import { describe, expect, it } from 'vitest';
import type { ApplyAction, ConfigResolution, PortableSettingResult, RestoreEntryRow } from '@/types';
import { settingsLeftOut, settingsThatCanStayOut, settingsWithoutApp, type SettingsAnswer, type SettingsPlan } from './left-out-settings';

/**
 * Every combination of where the app is, whose settings these are, whether the box for the other files is ticked,
 * and which engine answers. An app left out is given as the reason only when bringing it would bring the settings.
 * The person always ticks the settings of Demo Editor, and always leaves out at least one app.
 */
const action = (id: string, name: string, status = 'to_install'): ApplyAction => ({ id, ref: `Vendor.${id}`, driver: 'winget', name, status });
const OTHER = action('other', 'Other');
const THIRD = action('third', 'Third');

/** `owned`: the engine's map names the owner. It leaves out programs that have no settings to save any more. */
const PLACES = {
  'in the run': { actions: [action('demo', 'Demo Editor'), OTHER, THIRD], only: ['demo', 'third'], owned: true },
  'in the run, not in the map': { actions: [action('demo', 'Demo Editor'), OTHER, THIRD], only: ['demo', 'third'], owned: false },
  'left out': { actions: [action('demo', 'Demo Editor'), OTHER, THIRD], only: ['other', 'third'], owned: true },
  'left out, not in the map': { actions: [action('demo', 'Demo Editor'), OTHER, THIRD], only: ['other', 'third'], owned: false },
  'left out, already installed': { actions: [action('demo', 'Demo Editor', 'present'), OTHER, THIRD], only: ['other', 'third'], owned: true },
  'not in the list': { actions: [OTHER, THIRD], only: ['third'], owned: false },
} as const;
type Place = keyof typeof PLACES;
const KINDS = ['confirmed', 'only claimed', 'held back', 'held back set', 'preferences'] as const;
type Kind = typeof KINDS[number];
const ENGINES = ['2.38.1', 'newer', 'no list'] as const;
type Engine = typeof ENGINES[number];

const MODULE = 'apps.demo';
const inRun = (place: Place) => place.startsWith('in the run');
const file = (selected?: boolean): RestoreEntryRow => ({ type: 'copy', target: '/demo/a.xml', module: MODULE, selected });
const claimed = (selected?: boolean): RestoreEntryRow => ({ type: 'copy', target: '/demo/old.json', claimedModule: MODULE, selected });
const set = (selected?: boolean): RestoreEntryRow => ({ type: 'config-set', module: MODULE, captureId: 'demo-set', selected });
const theme: PortableSettingResult = { appId: 'demo', moduleId: MODULE, id: 'theme', class: 'preference', status: 'planned' };
const reason = (text: string) => ({ captureId: 'demo-set', moduleId: MODULE, configSetId: 'preferences', status: 'skipped', reason: text }) as ConfigResolution;

function planOf(place: Place, kind: Kind): SettingsPlan {
  const { actions, only, owned } = PLACES[place];
  const rows = { confirmed: [file()], 'only claimed': [claimed()], 'held back': [claimed()], 'held back set': [set()], preferences: [] }[kind];
  return {
    ticked: [MODULE],
    onlyAppIds: only,
    actions: [...actions],
    configModuleMap: { ...(owned ? { 'Vendor.demo': MODULE } : {}), 'Vendor.other': 'apps.other' },
    preferences: kind === 'preferences' ? [theme] : [],
    displayNames: { [MODULE]: 'Demo Editor' },
    restoreEntries: rows,
    configResolutions: kind === 'held back set' ? [reason('config_set_missing')] : [],
  };
}

/** What each engine answers, from its selection rules. */
function answerOf(place: Place, kind: Kind, box: boolean, engine: Engine): SettingsAnswer {
  if (engine === 'no list') return {};
  const comes = inRun(place)
    // 2.38 looks for the program on this computer. A newer engine restores ticked settings that no app of the file owns.
    || (engine === '2.38.1' ? place === 'left out, already installed' : place === 'not in the list');
  switch (kind) {
    case 'confirmed':
      return { restoreEntries: [file(comes)], configResolutions: comes ? [] : [reason('restore_filtered')] };
    case 'only claimed':
    case 'held back': {
      const selected = box && (engine === 'newer' || comes);
      return { restoreEntries: [claimed(selected)], configResolutions: selected ? [] : [reason('restore_filtered')] };
    }
    case 'held back set':
      return { restoreEntries: [set(comes)], configResolutions: [reason(comes ? 'config_set_missing' : 'restore_filtered')] };
    case 'preferences':
      return { restoreEntries: [], settings: inRun(place) ? [{ ...theme, status: 'restored' }] : [] };
  }
}

const THAT_APP = 'restored, because you left that app out. To restore them, set up again with it.';
const AN_APP = 'restored, because you left out an app. To restore them, set up again with all apps.';
const WERE_NOT = 'Settings of Demo Editor were not';
const MAY_NOT = 'Settings of Demo Editor may not have been';
const PREVIEW_NAMED = 'You leave out Demo Editor. Its ticked settings can stay out. If they do, the result names them.';
const PREVIEW_UNOWNED = 'You leave out an app. Ticked settings that belong to no app in the list can stay out too.';

/** The sentence that is true after the run. Undefined: an app left out is not the reason, or nobody knows. */
function trueSentence(place: Place, kind: Kind, engine: Engine): string | undefined {
  if (inRun(place) || kind === 'only claimed' || kind === 'held back' || kind === 'held back set') return undefined;
  if (kind === 'preferences') return `${WERE_NOT} ${THAT_APP}`;
  if (engine === 'no list') {
    if (place === 'not in the list') return undefined;
    return `${MAY_NOT} ${place === 'left out, not in the map' ? AN_APP : THAT_APP}`;
  }
  if (engine === '2.38.1' && place === 'left out, already installed') return undefined;
  if (engine === 'newer' && place === 'not in the list') return undefined;
  return `${WERE_NOT} ${place === 'not in the list' || place === 'left out, not in the map' ? AN_APP : THAT_APP}`;
}

const cases = (Object.keys(PLACES) as Place[]).flatMap(place => KINDS.flatMap(kind =>
  // A preference belongs to an app of the list.
  kind === 'preferences' && place === 'not in the list' ? []
    : [false, true].flatMap(box => ENGINES.map(engine => ({ place, kind, box, engine })))));

describe('settingsLeftOut', () => {
  it.each(cases)('$place | $kind | box $box | $engine', ({ place, kind, box, engine }) => {
    const sentence = trueSentence(place, kind, engine);
    expect(settingsLeftOut(planOf(place, kind), answerOf(place, kind, box, engine))).toEqual(sentence ? [sentence] : []);
  });

  it('says "some" when it knows about the preferences and not about the files', () => {
    const plan = { ...planOf('left out', 'confirmed'), preferences: [theme] };
    expect(settingsLeftOut(plan, {})).toEqual([`Some settings of Demo Editor were not ${THAT_APP}`]);
    expect(settingsLeftOut(plan, { restoreEntries: [file(false)], settings: [] })).toEqual([`${WERE_NOT} ${THAT_APP}`]);
  });

  it('goes by the answer when the preview has no list', () => {
    const plan = { ...planOf('left out', 'only claimed'), restoreEntries: undefined };
    expect(settingsLeftOut(plan, answerOf('left out', 'only claimed', false, '2.38.1'))).toEqual([]);
  });

  it('counts only the confirmed files of a module that also has claimed ones', () => {
    const plan = { ...planOf('left out', 'confirmed'), restoreEntries: [file(), claimed()] };
    expect(settingsLeftOut(plan, { restoreEntries: [file(true), claimed(false)] })).toEqual([]);
    expect(settingsLeftOut(plan, { restoreEntries: [file(false), claimed(false)] })).toEqual([`${WERE_NOT} ${THAT_APP}`]);
  });

  it('names what an app left out holds back beside a set that no app brings', () => {
    const plan = { ...planOf('left out', 'held back set'), restoreEntries: [set(), file()] };
    expect(settingsLeftOut(plan, { restoreEntries: [set(false), file(false)] })).toEqual([`${WERE_NOT} ${THAT_APP}`]);
  });
});

describe('settingsThatCanStayOut', () => {
  it.each((Object.keys(PLACES) as Place[]).flatMap(place => KINDS.map(kind => ({ place, kind }))))('$place | $kind', ({ place, kind }) => {
    if (kind === 'preferences' && place === 'not in the list') return;
    const appBringsThem = kind === 'confirmed' || kind === 'preferences';
    const expected = inRun(place) || !appBringsThem ? [] : [place === 'not in the list' ? PREVIEW_UNOWNED : PREVIEW_NAMED];
    expect(settingsThatCanStayOut(planOf(place, kind))).toEqual(expected);
  });
});

describe('settingsWithoutApp', () => {
  const names = { [MODULE]: 'Demo Editor' };
  const missing = reason('target_not_detected');
  const came = { ...missing, captureId: 'second', status: 'restored', reason: null } as ConfigResolution;

  it('names ticked settings whose app is not on the computer', () => {
    expect(settingsWithoutApp([MODULE], { configResolutions: [missing] }, names)).toEqual([
      'The settings of Demo Editor were not restored, because Endstate did not find this app on this computer. Install it, start it once, and set up again.',
    ]);
    expect(settingsWithoutApp([MODULE], { configResolutions: [missing, came] }, names)[0]).toMatch(/^Some settings of Demo Editor were/);
  });

  it('says nothing for a preview, for settings without a tick, and for settings that came back or have another reason', () => {
    expect(settingsWithoutApp([MODULE], { dryRun: true, configResolutions: [missing] }, names)).toEqual([]);
    expect(settingsWithoutApp([], { configResolutions: [missing] }, names)).toEqual([]);
    expect(settingsWithoutApp([MODULE], { configResolutions: [came, reason('restore_filtered')] }, names)).toEqual([]);
  });

  it('leaves settings that this version does not restore to the reason of the engine', () => {
    const answer: SettingsAnswer = {
      configResolutions: [missing], restoreEntries: [set(false)],
      warnings: [{ code: 'restore_entries_not_selected', moduleId: MODULE, message: 'Sign in here instead.' }],
    };
    expect(settingsWithoutApp([MODULE], answer, names)).toEqual([]);
    expect(settingsLeftOut(planOf('left out', 'confirmed'), answer)).toEqual([]);
    expect(settingsLeftOut(planOf('left out', 'confirmed'), { ...answer, warnings: [] })).toHaveLength(1);
  });
});
