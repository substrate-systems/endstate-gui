import { memo, useDeferredValue, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { ApplyAction, CommandWarning, DestinationChoice, DestinationChoices, EndstateError, RestoreEntryRow, SaveUnread, StayingItem } from '@/types';
import { BackendSetupNotice, oneTimePart } from '@/components/app/backend-setup-notice';
import { CommandWarningList, warningTexts } from '@/components/app/command-warning-list';
import { ConfigModuleSelector } from '@/components/app/overview/components/config-module-selector';
import { countAdditions, kindsOf } from '@/lib/additions';
import { administratorNews } from '@/lib/administrator-step';
import { SYSTEM_NAMES } from '@/lib/host-os';
import type { SetupChoices } from '@/lib/setup-choices';
import type { OwnPart, SetupScreen } from '@/lib/setup-look';
import { entriesOf } from '@/lib/join-apps';
import { claimedPhrase, ownEntries, staysAfterUndo } from '@/lib/restore-entries';
import type { SettingsRow } from '@/lib/setup-settings';
import { isPlainSet } from '@/lib/plain-files';
import { day } from '@/lib/manage-model';
import { besidesTheRow, type AskedVersion } from '@/lib/saved-versions';
import { NOT_IN_THE_SAVE, SAVE_AGAIN, unreadInSave } from '@/lib/save-unread';
import type { StaysFacts } from '@/lib/settings-folder';
import { disposition } from '@/lib/config-resolution-fold';
import { cannotSeeWhether, fitAdvice, fitText, unknownReason } from '@/lib/setup-reasons';
import { NOT_FOR_HERE } from '@/lib/engine-sentence';
import { asLine, withoutCounts } from '@/lib/setup-text';
import { NON_APP_SETTINGS_KINDS, SETTINGS_GROUP_COPY, appModuleKey, countSettingsPhrase, joinPhrases, settingIdsOfModules, settingsKind } from '@/lib/settings-kind';
import { ConfigResolutionList } from '../intent/config-resolution-list';
import { SetupSettingResults } from '../intent/destination-setup-details';
import { EntryRows, SettingsUndoLeaves, SetupOwnFiles } from '../intent/setup-own-files';
import { CLASHES_WITH_SETUP, comesAlong, comesInPart, isUnseen, needsSetup, waitsForClose, type AppRow } from './app-rows';
import { lookFirst, needsALook } from './look-first';
import { saysWhatStays } from '@/lib/engine-warnings';
import { heldFile, isBesideAnApp } from './run-rows';
import { appCount, isInRun, isLookedFor, type OtherWork, type SetupRow } from './rows';
import { SetupBoard, type BoardWork, type SetupBoardProps } from './setup-board';
import { SetupStopped, type SetupStoppedProps } from './setup-stopped';
import { OneTimeRow } from './one-time-row';
import { additionsPart } from './setup-additions';
import { noteButton, type SetupPartInfo } from './setup-part';
import { staysPart, type SettingsFolder } from './setup-stays';
import { undoLeaves } from './way-back';
import { VersionQuestions } from './version-questions';
import { WithCommands } from './with-commands';

/** What the person can change about the settings of a setup. */
export interface SettingsActions {
  onSettings: (on: boolean) => void;
  onOwn: (on: boolean) => void;
  onTickSettings: (rows: readonly SettingsRow[], ids: string[]) => void;
  onDevice: (sourceId: string, choice: DestinationChoice | null, part?: 'app' | 'device') => void;
  onVersion: (row: SettingsRow, question: AskedVersion, optionId?: string) => void;
  /** The switch for all extensions and tools, and the ticks of some. */
  onAdditions: (on: boolean) => void;
  onTickAdditions: (ids: string[], ticked: boolean) => void;
}

/** What the engine answered. */
interface ReadyAnswer {
  actions?: ApplyAction[];
  warnings?: CommandWarning[];
  restoreEntries?: RestoreEntryRow[];
  moduleNames?: Readonly<Record<string, string>>;
  destinationChoices?: DestinationChoices;
  staying?: readonly StayingItem[];
  unread?: SaveUnread;
  error?: EndstateError | null;
  success?: boolean;
}

interface SetupReadyProps extends SettingsActions, Pick<SetupBoardProps, 'busy' | 'system' | 'onTick' | 'onChoose' | 'onOpenLink' | 'onWalk' | 'onChoices' | 'onDone' | 'onSelectAll' | 'onRestart' | 'onTopic'> {
  /** The name of the save, and its day. */
  from: string;
  /** The name alone. */
  saveName: string;
  /** The save was opened with a password, and its readable copy goes when the person leaves it. */
  hasCopy?: boolean;
  /** When the save was made. Null or absent when nobody knows it. */
  savedAt?: string | null;
  rows: AppRow[];
  screen: SetupScreen;
  answer: ReadyAnswer;
  choices: SetupChoices;
  moduleNames: ReadonlyMap<string, string>;
  /** What stays in the save, whatever the person chooses. */
  stays: StaysFacts;
  /** The way to get it as ordinary files, with an engine that has one. */
  settingsFolder?: SettingsFolder;
  /** The setup is not what the person looked at before. */
  news?: string;
  /** This run can ask for the one-time setup. */
  asksForSetup: boolean;
  /** The one-time setup that the person said yes to, by what the engine says of it. Another one is another question. */
  setsUp: string | null;
  onSetUp: (what: string) => void;
  /** What the engine waits for before it looks again. */
  waitsFor?: string | null;
  /** No run can start now. */
  blocked: boolean;
  onStart: (setup?: 'consent' | 'decline') => void;
  onLookAgain: () => void;
}

/** One for each setting, and not for the module that holds some of them. */
const settingIdsOf = (rows: readonly SettingsRow[]): string[] => settingIdsOfModules(rows.map(({ id }) => id), new Map(rows.flatMap(({ id, preferences }) => (preferences.length && settingsKind(id) !== 'app' ? [[id, preferences.length] as const] : []))));

/** "The settings of 5 apps and 7 Windows settings". It counts settings, and not the modules that hold them. */
function settingsPhrase(rows: readonly SettingsRow[]): string {
  const ids = settingIdsOf(rows);
  const count = (kind: ReturnType<typeof settingsKind>) => ids.filter((id) => settingsKind(id) === kind).length;
  return joinPhrases([
    ...(count('app') > 0 ? [`the settings of ${appCount(count('app'))}`] : []),
    ...NON_APP_SETTINGS_KINDS.filter((kind) => count(kind) > 0).map((kind) => countSettingsPhrase(kind, count(kind))),
  ]);
}

/** How many apps have settings here. What belongs to the computer itself is no app. */
const appsWith = (rows: readonly SettingsRow[]): number => rows.filter(({ id }) => settingsKind(id) === 'app').length;

/** So many facts about the settings stand beside the switch. More of them stand in the list alone. */
const MANY = 2;

/** The buttons for what stands in a box. */
const SEE_SETTINGS = 'See the settings';
const seeOwn = ({ rows }: OwnPart): string => (rows.length > 0 ? 'See the files' : 'See the places');

const ONLY_SETTINGS = 'This save has only its settings, not the app';

/** What there is to know of settings that are not simply the same ones again, for example that they change into a newer form. */
function engineWords({ captures }: SetupScreen['settings'][number]): string {
  const says = besidesTheRow(captures).filter((row) => disposition(row) === 'attention').flatMap((row) => (
    // Of plain files this sentence is about their version, and says nothing of what the look found.
    isPlainSet(row) && !row.reason ? (row.status === 'failed' ? 'Endstate could not check all of these files, so some may not come along' : [])
      : [fitText(row), fitAdvice(row)].filter(Boolean).join(' ')));
  return [...new Set(says)].join(' ').replace(/\.$/, '');
}

/** The settings with what the person has to know of each. The engine makes a row of its own for settings whose app is not in the setup. */
function settingsWithNotes({ settings }: SetupScreen, { actions = [] }: ReadyAnswer, held: readonly SettingsRow[]): SetupScreen['settings'] {
  const alone = new Set(actions.flatMap(({ standsFor }) => (standsFor ? [appModuleKey(standsFor)] : [])));
  const clashing = clashingIn({ settings });
  return [...settings].sort((a, b) => a.displayName.localeCompare(b.displayName)).map((row) => {
    const note = [alone.has(appModuleKey(row.id)) && ONLY_SETTINGS, held.includes(row) && row.ticked && 'Waits for the one-time setup', row.note ?? row.partly, waitsForClose(row) && (isUnseen(row) ? asLine(cannotSeeWhether('the app')) : `Close ${row.displayName} first, or they stay as they are`),
      row.ticked && row.needsVersion && !row.needsStart && !row.versionNote && 'Choose a version, or they stay as they are',
      row.versionNote, row.clashes && clashWord(clashing.filter((other) => other !== row))].filter(Boolean).join('. ') || engineWords(row);
    const notes = [note.replace(/\.$/, ''), row.replaces && 'Has settings here already, which this setup replaces', row.stays && `A part of them stays in the save. ${row.stays}`].filter(Boolean).join('. ');
    return notes || row.why ? { ...row, ...(notes && { note: asLine(notes) }), ...(row.why && { why: asLine(row.why) }) } : row;
  });
}

/** The settings are about one thing, so the verb is too. */
const isOne = (rows: readonly SettingsRow[]): boolean => rows.length === 1 && settingsKind(rows[0].id) !== 'app' && /^1 /.test(settingsPhrase(rows));

/** "Notes", "Notes and Mail", "Notes and 3 others". */
function namesIn(rows: readonly SettingsRow[]): string {
  const [first, second, ...more] = rows.map(({ displayName }) => displayName);
  return !second ? first : more.length === 0 ? `${first} and ${second}` : `${first} and ${more.length + 1} others`;
}

/** Some settings of these come along, and others wait for the person. */
const someOf = (rows: readonly SettingsRow[]): string => `some settings of ${namesIn(rows)}`;
const thatStart = (rows: readonly unknown[]): string => `wait for a start of ${rows.length === 1 ? 'the app' : 'these apps'}`;
const startOnce = (rows: readonly unknown[]): string => `Start ${rows.length === 1 ? 'it' : 'them'} once, then set up again.`;
/** Settings that wait until their app was started: it has no place for them yet, or Endstate cannot tell. `isPart`: others of the same app come along now. */
const waitsForStart = (rows: readonly SettingsRow[], isPart: boolean): string =>
  `${isPart ? 'Some' : 'The'} settings of ${namesIn(rows)} ${thatStart(rows)}`;
/** The same of files that the setup writes itself, for an app that only the setup names. */
const ownWaitsForStart = ({ waitFor }: OwnPart): string => `Files for ${claimedPhrase(waitFor)} ${thatStart(waitFor)}`;

/** Settings that write to the same place, by name. The engine writes none of them. */
const clashingIn = ({ settings }: Pick<SetupScreen, 'settings'>) => settings.filter(({ clashes }) => clashes).sort((a, b) => a.displayName.localeCompare(b.displayName));
const clashWord = (others: readonly SettingsRow[]): string => (others.length === 0 ? CLASHES_WITH_SETUP
  : others.length === 1 ? `${others[0].displayName} writes to the same place. Leave one out, or neither comes along`
    : `${namesIn(others)} are written to the same places. Leave some out, or none of them comes along`);
const clashNote = (rows: readonly SettingsRow[]): string => (rows.length === 1 ? `The settings of ${rows[0].displayName} stay as they are, because this setup writes to the same place itself.`
  : rows.length === 2 ? `${namesIn(rows)} write to the same place, so neither comes along. Leave one out.`
    : `${namesIn(rows)} write to the same places, so none of them comes along. Leave some out.`);

const DESCRIPTIONS: Partial<Record<ReturnType<typeof settingsKind>, string>> = {
  windows: 'Changes this PC’s Windows preferences to match your saved setup.',
  desktop: 'Changes this computer’s GNOME or KDE preferences to match your saved setup.',
};

function SettingsDetails({ screen, answer, choices, moduleNames, busy, onTickSettings, onDevice, onVersion, held }: SetupReadyProps & { held: readonly SettingsRow[] }) {
  const settings = settingsWithNotes(screen, answer, held);
  return (
    <div className="space-y-3">
      {!choices.restores && (
        <ul aria-label="Settings in this setup" className="space-y-1.5 text-[14px]">
          {settings.map((row) => (
            <li key={row.id} className="[overflow-wrap:anywhere]">{row.displayName}{(row.why ?? row.note) && <span className="block text-[13px] text-muted-foreground">{row.why ?? row.note}</span>}</li>
          ))}
        </ul>
      )}
      {choices.restores && (['app', ...NON_APP_SETTINGS_KINDS] as const).map((kind) => {
        const rows = settings.filter(({ id }) => settingsKind(id) === kind);
        const copy = kind === 'app' ? undefined : SETTINGS_GROUP_COPY[kind];
        return (
          <ConfigModuleSelector
            key={kind}
            rows={rows}
            onChange={(ids) => { if (!busy) onTickSettings(rows, ids); }}
            below={(row) => {
              const asked = rows.find(({ id }) => id === row.id)?.asked ?? [];
              return asked.length > 0 && <VersionQuestions name={row.displayName} asked={asked} busy={!!busy} onChoose={(...choice) => onVersion(row, ...choice)} />;
            }}
            // Settings that belong to no app get their own group, so choosing app settings never also changes the computer itself.
            title={copy?.heading ?? 'Settings of apps'}
            description={DESCRIPTIONS[kind]}
            entryNoun={copy?.entry}
            testId={copy && `config-module-selector-${kind}`}
          />
        );
      })}
      {choices.restores && <SettingsUndoLeaves rows={screen.undo.rows} />}
      <SetupSettingResults isLook items={screen.preferences} actions={answer.actions} choices={answer.destinationChoices} onChange={(...choice) => { if (!busy) onDevice(...choice); }} />
      <ConfigResolutionList
        isLook
        // Each module has a row above.
        isTold={() => true}
        resolutions={screen.resolutions}
        moduleDisplayNames={moduleNames}
      />
    </div>
  );
}

/** A sentence of a line, and what follows it. */
function inTwo(text: string): { text: string; note?: string } {
  const end = text.indexOf('. ');
  return end < 0 ? { text } : { text: text.slice(0, end), note: asLine(text.slice(end + 2)) };
}

/**
 * The parts of a setup that are no apps: its settings, what it writes itself, and what the engine notes. `held`: the
 * settings that wait for the one-time setup with their apps.
 */
function partsOf(props: SetupReadyProps, held: readonly SettingsRow[]): SetupPartInfo[] {
  const { screen, answer, choices, onSettings, onOwn } = props;
  const { own, undo } = screen;
  const others = screen.settings.filter((row) => !held.includes(row));
  // Without any others, the box is about these.
  const settings = others.length > 0 ? others : screen.settings;
  const savedOn = props.savedAt ? day(props.savedAt, new Date()) : null;
  // What stands above the buttons is no note as well.
  const above = blockedBy(props.rows).map(asLine);
  const warnings = screen.warnings.filter((warning) => !needsALook(warning) && !above.includes(warningTexts({ warnings: [warning], actions: answer.actions, moduleNames: answer.moduleNames })[0]));
  const available = settings.filter(({ works }) => works);
  const chosen = choices.restores ? settings.filter((row) => comesAlong(row) && !held.includes(row)) : [];
  const waitsForSetup = choices.restores ? held.filter(comesAlong) : [];
  const whole = chosen.filter((row) => !comesInPart(row));
  const inPart = chosen.filter(comesInPart);
  const idle = choices.restores ? settings.filter(({ ticked, note }) => ticked && note) : [];
  const partly = chosen.filter((row) => row.partly);
  const staying = chosen.filter((row) => row.stays);
  const replaced = chosen.filter((row) => row.replaces);
  const open = choices.restores ? settings.filter(waitsForClose) : [];
  const unseen = open.filter(isUnseen);
  const seen = open.filter((row) => !unseen.includes(row));
  const clashing = choices.restores ? clashingIn(screen) : [];
  const starting = choices.restores ? settings.filter((row) => row.ticked && row.needsStart) : [];
  const starts = [starting.filter((row) => !inPart.includes(row)), starting.filter((row) => inPart.includes(row))].filter((rows) => rows.length > 0);
  const versioned = choices.restores ? settings.filter((row) => row.ticked && row.asked) : [];
  const waiting = versioned.filter((row) => row.needsVersion);
  const decided = versioned.filter((row) => !row.needsVersion);
  // No undo on Windows takes them back. It stands with the other words about undo, or else with the additions.
  const added = props.system === SYSTEM_NAMES.windows ? kindsOf(screen.additions.chosen) : [];
  const leaves = added.length > 0 && undoLeaves([...(props.rows.some(isInRun) ? ['apps'] : []), ...added]);
  let hasUndoWords = chosen.length > 0;
  const parts: SetupPartInfo[] = [];

  if (settings.length > 0) {
    const say = (rows: typeof settings, verb: string) => { const phrase = settingsPhrase(rows); return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)} ${verb}`; };
    // What the switch does not turn on is said, so that no setting goes missing without a word.
    const off = chosen.length > 0 ? available.filter(({ ticked }) => !ticked) : [];
    // These come along as soon as the person says where the sound goes.
    const asking = settings.filter(({ works, preferences }) => !works && preferences.some(({ reason }) => reason === 'choose_playback_device'));
    const lost = available.length > 0 ? settings.filter((row) => !row.works && !asking.includes(row)) : [];
    const shown = whole.length > 0 ? whole : available.length > 0 ? available : settings;
    const verb = whole.length > 0 ? (isOne(whole) ? 'comes along' : 'come along') : available.length > 0 ? 'can come along' : asking.length === settings.length ? 'wait for a choice from you' : 'can’t come along';
    // The line is about what waits when nothing else is ticked.
    const isStart = whole.length === 0 && starts.length === 1 && settings.every((row) => !row.ticked || starting.includes(row));
    // The title of the box says what a press does. What is otherwise so is the first sentence below it.
    const text = available.length > 0 ? `Bring back ${settingsPhrase(shown)}` : say(shown, verb);
    const lead = isStart ? waitsForStart(starting, inPart.length > 0)
      : inPart.length > 0 && whole.length === 0 ? `Some settings of ${namesIn(inPart)} come along`
        : choices.restores && available.length > 0 && whole.length === 0 && (idle.length + open.length + clashing.length + starting.length + waiting.length + waitsForSetup.length > 0 ? 'No settings come along' : 'No settings are chosen');
    const see = available.length > 0 ? `“${SEE_SETTINGS}”` : '“See them”';
    const stay = (rows: typeof settings) => `or ${rows.some((row) => inPart.includes(row)) ? 'some of ' : ''}${rows.length === 1 ? 'its' : 'their'} settings stay as they are.`;
    const facts = ([
      [seen, () => `Close ${namesIn(seen)} first, ${stay(seen)}`],
      [unseen, () => cannotSeeWhether(namesIn(unseen), unseen.length > 1)],
      ...starts.map((rows) => [rows, () => (isStart ? `${startOnce(rows)}${inPart.length > 0 ? ' The others come along now.' : ''}` : `${waitsForStart(rows, inPart.includes(rows[0]))}. ${startOnce(rows)}`)]),
      [waiting, () => `Choose a version for ${namesIn(waiting)}, ${stay(waiting)}`],
      [clashing, () => clashNote(clashing)],
      [partly, () => (partly.length === 1 ? `${partly[0].displayName}: ${partly[0].partly!.charAt(0).toLowerCase()}${partly[0].partly!.slice(1)}.`
        : `Of ${appCount(partly.length)} only a part comes along. ${see} says which.`)],
      [staying, () => `A part of the settings of ${namesIn(staying)} stays in the save. ${see} says why.`],
      [idle, () => `${say(idle, isOne(idle) ? 'is' : 'are')} ticked, but not in this run.`],
      [off, () => `${say(off, isOne(off) ? 'stays' : 'stay')} off until you choose ${isOne(off) ? 'it' : 'them'}.`],
      [asking.length < settings.length ? asking : [], () => `${say(asking, 'wait for a choice from you')}. ${see} has it.`],
      // The list behind the button below says which ones, and why.
      [lost, () => { const many = settingIdsOf(lost).length; return `${many === 1 ? '1 other' : `${many} others`} can’t come along.`; }],
      [waitsForSetup, () => `${say(waitsForSetup, isOne(waitsForSetup) ? 'waits' : 'wait')} for the one-time setup.`],
    ] as Array<[typeof settings, () => string]>).filter(([rows]) => rows.length > 0);
    const about = new Set(facts.flatMap(([rows]) => rows));
    // Nothing waits for this choice, so it gives way to what does.
    if (facts.length < MANY && decided.some((row) => !about.has(row))) facts.push([decided, () => `You can choose the version of the settings of ${namesIn(decided)}. ${see} has the choice.`]);
    const isOff = !choices.restores && available.length > 0;
    const note = [...new Set([
      isOff && (savedOn ? `The ones from ${savedOn}. Off until you turn it on.` : 'Off until you turn it on.'),
      lead && `${lead}.`,
      ...(facts.length > MANY ? [`Something to know about ${settingsPhrase(screen.settings.filter((row) => about.has(row)))}.`, `${see} says what.`] : facts.map(([, says]) => says())),
      // Beside something that waits for the person, the day is no news.
      chosen.length > 0 && facts.length === 0 && !lead && savedOn && `From the save of ${savedOn}.`,
      replaced.length > 0 && `${namesIn(replaced)} ${replaced.length === 1 ? 'has' : 'have'} settings here already. This setup replaces them.`,
      chosen.length > 0 && undo.sentence,
      chosen.length > 0 && undo.rows.length > 0 && `${see} says what.`,
      chosen.length > 0 && leaves,
    ])].filter(Boolean).join(' ');
    parts.push({
      id: 'settings', text, label: text, on: choices.restores && available.length > 0,
      note: asLine(note) || undefined,
      onChange: available.length > 0 ? onSettings : undefined,
      details: { title: 'Settings', see: SEE_SETTINGS, content: <SettingsDetails {...props} held={held} /> },
    });
  }
  if (own) {
    const places = own.networkPaths.length;
    const placeText = `${places} ${places === 1 ? 'place' : 'places'} on your network`;
    // The engine takes the setup's own files only in a run with settings. Without settings this switch asks for both.
    const canChoose = choices.restores || available.length === 0;
    // A press writes something of it.
    const writes = !!own.count;
    const isAlone = own.ticked && chosen.length === 0 && (writes || places > 0);
    const tellsUndo = isAlone && canChoose;
    const stays = own.ticked && ownEntries(answer.restoreEntries).some(staysAfterUndo);
    // One warning is about one file.
    const held = choices.restores && own.ticked ? warnings.filter(isBesideAnApp) : [];
    const heldNote = held.length > 0 && `${own.rows.length === 1 ? 'It stays' : held.length === 1 ? `${heldFile(held[0]) || 'One of them'} stays` : `${held.length} of them stay`} out, because the settings of an app go to the same place and come first.`;
    const [waits, start] = own.waitFor.length > 0 ? [ownWaitsForStart(own), startOnce(own.waitFor)] : [];
    const isStart = !!waits && !writes && places === 0;
    const undoNote = [heldNote, isStart ? start : waits && `${waits}. ${start}`, own.replaces && `${own.rows.length === 1 ? 'It is' : 'Some of them are'} here already. This setup replaces ${own.rows.length === 1 ? 'it' : 'those'}.`, isAlone ? undo.sentence : stays && 'Undo does not bring back everything here.', stays && `${canChoose ? `“${seeOwn(own)}”` : '“See them”'} says what.`, tellsUndo && leaves].filter(Boolean).join(' ');
    hasUndoWords ||= tellsUndo;
    parts.push({
      id: 'own', label: own.rows.length > 0 ? 'Write the files of the setup' : 'Check the places of the setup',
      text: isStart ? waits : writes ? `This setup writes ${own.count} itself${places > 0 ? `, and checks ${placeText}` : ''}` : `This setup checks ${placeText}`,
      note: !canChoose ? 'You can choose this once the settings are on' : asLine(undoNote) || undefined,
      on: choices.restores && own.ticked,
      onChange: canChoose ? onOwn : undefined,
      details: { title: own.rows.length > 0 ? 'Files this setup writes itself' : 'Places this setup checks', see: seeOwn(own), content: <SetupOwnFiles {...own} /> },
    });
  }
  const additions = additionsPart({ view: screen.additions, undo: (!hasUndoWords && leaves) || undefined, busy: props.busy, onSwitch: props.onAdditions, onTick: props.onTickAdditions });
  if (additions) parts.push(additions);
  const stays = staysPart({ facts: props.stays, names: props.moduleNames, folder: props.settingsFolder });
  if (stays) parts.push(stays);
  const missing = unreadInSave(answer.unread);
  if (missing) parts.push({ id: 'unread', label: NOT_IN_THE_SAVE, text: missing.text, details: { title: NOT_IN_THE_SAVE, content: <div className="space-y-3 text-[13.5px]"><p>{SAVE_AGAIN}</p><EntryRows rows={missing.list.map(({ name, says }) => ({ place: name, notes: [says] }))} /></div> } });
  // The box of the settings says how many stay behind, and its list has the reason for each.
  const notes = settings.some(({ works }) => !works) ? warnings.filter((warning) => !saysWhatStays(warning)) : warnings;
  if (notes.length > 0) {
    const [first, ...more] = warningTexts({ warnings: notes, actions: answer.actions, moduleNames: answer.moduleNames });
    parts.push({
      id: 'notes', label: 'Notes', ...noteButton(notes, first),
      details: { title: more.length > 0 ? 'Notes about this setup' : 'Note about this setup', content: <CommandWarningList warnings={notes} actions={answer.actions} moduleNames={answer.moduleNames} /> },
    });
  }
  return parts;
}

/** The engine cannot use the package manager of this app on such a computer. No look changes that. */
const isForNoComputerHere = ({ message }: ApplyAction): boolean => NOT_FOR_HERE.test(message ?? '');

/**
 * What the person has to do before a run can get some apps: what the engine says of those that it cannot reach here, when
 * this app has no words for the reason. Each sentence stands once, and the list has all of them.
 */
function blockedBy(rows: readonly AppRow[]): string[] {
  const said = [...new Set(rows.filter(({ group, action }) => group === 'unknown' && !isForNoComputerHere(action)).flatMap(({ action }) => unknownReason(action) ?? []))];
  return said.length <= MANY ? said : said.slice(0, 1);
}

const Said = ({ children }: { children: ReactNode }) => <div className="mx-auto max-w-[680px] break-words text-center text-[14px]">{children}</div>;

/**
 * The setup before it does anything, from what the engine says and what the person chose. While Endstate looks and
 * installs, the same board shows how far it is, so that no app leaves its place. A run that stopped is still a part of it.
 */
export function SetupReady(props: SetupReadyProps | { work: BoardWork } | { stopped: SetupStoppedProps }) {
  // The page after the look is built in small parts, and the look stays on the screen until all of it is there.
  const last = useDeferredValue(props);
  const isBuilt = 'work' in props || !('work' in last) || last.work.step !== 'looking';
  return <ReadyBoard {...(isBuilt ? props : last)} />;
}

const ReadyBoard = memo(function ReadyBoard(props: SetupReadyProps | { work: BoardWork } | { stopped: SetupStoppedProps }) {
  if ('stopped' in props) return <SetupStopped {...props.stopped} />;
  if ('work' in props) return <SetupBoard work={props.work} rows={[]} sub={null} system="" parts={[]} onWalk={() => {}} onChoices={() => {}} />;
  const { from, saveName, system, screen, answer, choices, news, blocked, busy, waitsFor, onStart, onLookAgain } = props;
  const { backendSetup } = screen;
  const doesOwn = choices.restores && !!screen.own?.ticked && (!!screen.own.count || screen.own.networkPaths.length > 0);
  // No ticked app waits for the one-time setup, so this run does not ask for it. A setup that no app waits for is for the settings.
  const waiting = props.rows.filter(needsSetup);
  // The files can come without their app only when they are ready to write.
  const waitingIds = new Set(waiting.flatMap(({ action }) => entriesOf(action).map(({ id }) => id)));
  const hasOther = props.rows.some((row) => (isInRun(row) && !needsSetup(row)) || isLookedFor(row)) || doesOwn
    || screen.additions.chosen.some(({ afterApp }) => !afterApp || !waitingIds.has(afterApp))
    || (choices.restores ? screen.settings.filter(comesAlong) : []).some(({ entries, owners, captures, preferences }) => {
      const independent = !owners || owners.some((id) => !waitingIds.has(id));
      // `selected` is of the last look, and a tick starts no new one. So it only speaks of files whose app waits.
      return [...captures, ...preferences].some((row) => row.status === 'planned' && (independent || (row.selected !== false && isPlainSet(row))))
        || (entries > 0 && !captures.some(isPlainSet));
    });
  const wantsSetup = waiting.length === 0 || waiting.some(({ ticked }) => ticked);
  const asksForSetup = props.asksForSetup && wantsSetup;
  const what = backendSetup.state === 'none' ? '' : `${backendSetup.warning.driver} ${withoutCounts(backendSetup.warning.message, '')}`;
  // With something else to do the apps that need it wait for a yes. Without, the one-time setup is all that Install is about.
  const isUndecided = props.asksForSetup && hasOther && props.setsUp !== what;
  const isOpenQuestion = isUndecided && wantsSetup;
  // They have a place of their own then, also without their tick, so that nothing moves under a tick.
  const rows = isUndecided ? props.rows.map((row) => (!needsSetup(row) ? row
    : isInRun(row) ? { ...row, group: 'setup' as const, word: undefined } : row.home === 'ready' ? { ...row, home: 'setup' as const } : row)) : props.rows;
  const held = isOpenQuestion ? screen.settings.filter(({ owners }) => !!owners?.length && owners.every((id) => waitingIds.has(id))) : [];
  const chosen = choices.restores ? screen.settings.filter((row) => comesAlong(row) && !held.includes(row)) : [];
  const whole = chosen.filter((row) => !comesInPart(row));
  const writes = !!screen.own?.count;
  const added = screen.additions.chosen;
  // Files that all wait for a start of their app are no work for this run.
  const other: OtherWork | undefined = whole.length > 0 ? { text: settingsPhrase(whole), label: 'Bring back the settings', one: isOne(whole) }
    : chosen.length > 0 ? { text: someOf(chosen), label: 'Bring back some settings' }
    : doesOwn ? { text: writes ? 'the files of this setup' : 'the places of this setup', label: writes ? 'Write the files' : 'Check the places' }
    : added.length > 0 ? { text: countAdditions(added), label: `Install ${countAdditions(added)}`, one: added.length === 1 } : undefined;
  const failed = answer.success === false;
  // About settings that stay in the save there is nothing to look at.
  const looks = choices.restores ? lookFirst(screen.warnings, { rows, moduleNames: props.moduleNames, settings: screen.settings }).filter(({ module }) => !screen.settings.some(({ id, ticked, works }) => appModuleKey(id) === appModuleKey(module) && !(ticked && works))) : [];
  // What the look could not find out, or found in the way, the next one can answer.
  const wayOn = blockedBy(rows);
  const canAnswerMore = failed || rows.some(({ group }) => group === 'unchecked') || wayOn.length > 0 || (choices.restores && screen.settings.some(waitsForClose));
  const forAdministrator = administratorNews(rows);
  /** The switches in the card of an app. Without settings in the run theirs would turn on those of every app. */
  const bringOf = (row: SetupRow) => {
    const ids = new Set(rows.flatMap((other) => (other.key === row.key ? entriesOf(other.action).map(({ id }) => id) : [])));
    const theirs = choices.restores ? screen.settings.filter(({ works, owners }) => works && owners?.some((id) => ids.has(id))) : [];
    const extensions = screen.additions.offered.filter(({ id }) => rows.some((other) => other.key === row.key && other.extensions?.includes(id)));
    return [
      ...(theirs.length === 0 ? [] : [{ label: 'Bring its settings', on: theirs.some(({ ticked }) => ticked), onChange: (on: boolean) => props.onTickSettings(theirs, on ? theirs.map(({ id }) => id) : []) }]),
      ...(extensions.length === 0 ? [] : [{ label: `Install its ${countAdditions(extensions)}`, says: 'Extensions', on: screen.additions.on && extensions.some(({ ticked }) => ticked), onChange: (on: boolean) => props.onTickAdditions(extensions.map(({ id }) => id), on) }]),
    ];
  };
  const canCheck = canAnswerMore || rows.some(({ checksAgain }) => checksAgain);
  const wanted = waiting.filter(({ ticked }) => ticked !== false);
  const shownWaiting = wanted.map(({ action, name }) => ({ id: action.id, name }));
  const canSetUp = asksForSetup && !blocked && !failed;
  const oneTime = canSetUp && !isOpenQuestion ? oneTimePart(backendSetup, shownWaiting) : null;
  const asksAboutSetup = backendSetup.state !== 'none' && wantsSetup && !canSetUp;
  const isAllHere = !failed && !other && rows.length > 0 && rows.every(({ group }) => group === 'here');
  // The line says how many bring their settings. Settings of the computer itself are no app. While they are off, their box says how many could.
  const come = appsWith(chosen);
  return (
    <SetupBoard
      rows={rows}
      sub={busy ? waitsFor ?? 'Endstate looks at this computer again'
        : isAllHere ? `This computer has ${rows.length === 1 ? 'the app' : `all ${appCount(rows.length)}`} from ${saveName}`
          : `From ${from}${come > 0 ? `. ${come} ${come === 1 ? 'brings its' : 'bring their'} settings` : ''}`}
      system={system}
      other={other}
      looks={looks}
      // First what the run asks of the person: a small window can hide a later line.
      parts={[...(oneTime ? [oneTime] : []), ...partsOf(props, held), ...(forAdministrator ? [{ id: 'administrator', label: 'The administrator password', isLock: true, ...inTwo(forAdministrator) }] : [])]}
      bringOf={bringOf}
      onRestart={props.onRestart}
      onTopic={props.onTopic}
      obstacle={screen.obstacle}
      busy={busy}
      onTick={props.onTick}
      onChoose={props.onChoose as (row: SetupRow, id: string) => void}
      onOpenLink={props.onOpenLink}
      onWalk={props.onWalk}
      onChoices={props.onChoices}
      onDone={props.onDone}
      onSelectAll={props.onSelectAll}
      asksPassword={system === SYSTEM_NAMES.darwin && rows.some((row) => isInRun(row) && row.action.driver === 'brew')}
      crowded={asksAboutSetup || isOpenQuestion || !!oneTime || !!news}
      again={canCheck ? { onPress: onLookAgain, instead: failed, isExtra: !canAnswerMore } : undefined}
      onStart={blocked || failed ? undefined : () => onStart(!asksForSetup ? undefined : isOpenQuestion ? 'decline' : 'consent')}
      setsUp={asksForSetup && !isOpenQuestion}
    >
      {canSetUp && isOpenQuestion && backendSetup.state !== 'none' && (
        <OneTimeRow
          driver={backendSetup.warning.driver}
          count={wanted.length}
          disabled={busy}
          onLeaveOut={props.onTick && wanted.some(({ ticked }) => ticked) ? () => props.onTick!(wanted.filter(({ ticked }) => ticked), false) : undefined}
          onSetUp={() => props.onSetUp(what)}
        />
      )}
      {props.hasCopy && <Said><p className="text-muted-foreground">A copy without a password is in Endstate’s own folder. It goes after you leave this save or close Endstate</p></Said>}
      {news && <Said><p role="status" className="font-medium text-status-warning">{news}</p></Said>}
      {wayOn.map((text) => (
        <Said key={text}>
          <p><WithCommands text={asLine(text)} /></p>
        </Said>
      ))}
      {answer.error && <Said><p role="alert" className="text-status-danger">{answer.error.message}</p>{answer.error.remediation && <p className="text-muted-foreground">{answer.error.remediation}</p>}</Said>}
      {asksAboutSetup && (
        <BackendSetupNotice setup={backendSetup} shown={shownWaiting}>
          {/* The button below does the same. */}
          {(backendSetup.state === 'needs-terminal' || backendSetup.state === 'blocked') && !canCheck && <Button variant="secondary" size="sm" className="rounded-full" disabled={busy || blocked} onClick={onLookAgain}>Check again</Button>}
        </BackendSetupNotice>
      )}
    </SetupBoard>
  );
});
