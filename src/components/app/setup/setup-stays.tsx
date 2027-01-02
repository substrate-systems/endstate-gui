/** “What stays in the save”: every app of which settings do not come, and the way to get them as ordinary files. */

import { useEffect, useRef, useState } from 'react';
import { engineSentence } from '@/lib/engine-sentence';
import { lockedFileOfRemoved, openedFolderOf, whileOpenedSaveRuns } from '@/lib/opened-saves';
import { joinPhrases } from '@/lib/settings-kind';
import { amountOf, countedStays, findSettings, isUnchecked, privateFacts, saveStays, writeSettings, type ExtractSettings, type ExtractSettingsData, type StaysFacts, type StaysView } from '@/lib/settings-folder';
import { asLine } from '@/lib/setup-text';
import { SideButton, WorkingButton } from '../board/parts';
import { Question } from '../board/question';
import { NewsList } from './news-list';
import type { SetupPartInfo } from './setup-part';

export const STAYS_TITLE = 'What stays in the save';

export interface SettingsFolderActions {
  /** A folder in the home folder of the person that is not there yet. */
  free: (saveName: string) => Promise<string>;
  /** `choices`: the file with what the person chose for apps that have another one here. */
  extract: (save: string, choices: string | undefined, ...args: Parameters<ExtractSettings>) => ReturnType<ExtractSettings>;
  open: (folder: string) => Promise<unknown>;
}

type Step = { at: 'new' | 'looking' | 'ready' | 'asks' | 'writing' } | { at: 'unread' | 'unwritten'; why: string } | { at: 'written'; data: ExtractSettingsData; cannotOpen?: boolean };
interface State { key: string; step: Step; found?: { data: ExtractSettingsData; also: readonly string[]; folder: string; hasLeftOut?: boolean }; /** The look before this one could not check the computer. */ wasUnchecked?: boolean }

export interface SettingsFolder {
  step: Step;
  found?: State['found'];
  wasUnchecked?: boolean;
  /** The save has a password, and the files will not. */
  isLocked: boolean;
  look: () => Promise<void>;
  ask: () => void;
  /** The person does not want the folder now. */
  leave: () => void;
  write: () => Promise<void>;
  open: () => Promise<void>;
}

const COPY_GONE = 'The copy of your save without a password is removed. Open the save again to get these settings.';
const said = (error: unknown): string => engineSentence(error instanceof Error ? error.message : String(error));

/** The folder of one save, before a setup or after it. It lives on the page, so a list that the person closes forgets nothing. */
export function useSettingsFolder({ actions, save, name, isAfterRun, notHere, tried, choices, canLook }: { actions?: SettingsFolderActions; save?: string; name: string; isAfterRun: boolean; /** Settings of programs that are not here, which the engine has to be asked for by name. */ notHere: readonly string[]; /** Settings that the run was about and did not write. */ tried?: readonly string[]; /** The file with the choices, and what is in it. */ choices?: { path?: string; apps?: unknown }; /** The page stands, and the engine does nothing else. */ canLook: boolean }): SettingsFolder | undefined {
  const key = JSON.stringify([save, isAfterRun, notHere, tried, choices]);
  const [state, setState] = useState<State>({ key, step: { at: 'new' } });
  const now = useRef(state);
  const put = (next: Partial<State>) => { now.current = { ...now.current, ...next, key }; setState(now.current); };
  /** A late answer about another save, or from before the setup, changes nothing here. */
  const isNow = () => now.current.key === key;
  const shown: State = state.key === key ? state : { key, step: { at: 'new' } };
  // The line has no number before the answer, so the look begins with the page and not with a press.
  const begin = useRef<() => void>();
  const isDue = canLook && !!actions && save !== undefined && shown.step.at === 'new';
  useEffect(() => { if (isDue) begin.current?.(); }, [isDue, key]);
  if (!actions || save === undefined) return undefined;
  const run: ExtractSettings = (...args) => whileOpenedSaveRuns(save, () => actions.extract(save, choices?.path, ...args));
  const open = async (folder: string, data: ExtractSettingsData) => {
    const cannotOpen = await actions.open(folder).then(() => false, () => true);
    if (isNow()) put({ step: { at: 'written', data, cannotOpen } });
  };
  const look = async () => {
      // A second look is for a failure, and for a computer that Endstate could not check.
      if (isNow() && !['new', 'unread', 'ready'].includes(now.current.step.at)) return;
      const { found: last, wasUnchecked } = now.current;
      put({ step: { at: 'looking' }, found: undefined, wasUnchecked: isNow() && (last ? isUnchecked(last.data) : wasUnchecked) });
      if (lockedFileOfRemoved(save)) return put({ step: { at: 'unread', why: COPY_GONE } });
      try {
        const folder = await actions.free(name);
        const found = await findSettings(run, folder, notHere, tried);
        if (!isNow()) return;
        put(found.failed !== undefined ? { step: { at: 'unread', why: found.failed } } : { step: { at: 'ready' }, found: { ...found, folder } });
      } catch (error) {
        if (isNow()) put({ step: { at: 'unread', why: said(error) } });
      }
  };
  begin.current = () => void look();
  return {
    step: shown.step, found: shown.found, wasUnchecked: shown.wasUnchecked, isLocked: !!openedFolderOf(save), look,
    ask: () => put({ step: { at: 'asks' } }),
    leave: () => { if (now.current.step.at === 'asks') put({ step: { at: 'ready' } }); },
    write: async () => {
      const { found } = now.current;
      if (!found || now.current.step.at === 'writing') return;
      put({ step: { at: 'writing' } });
      if (lockedFileOfRemoved(save)) return put({ step: { at: 'unwritten', why: COPY_GONE } });
      try {
        // Another program can have taken the name since the look.
        const written = await writeSettings(run, await actions.free(name), found.also);
        if (written.failed !== undefined) { if (isNow()) put({ step: { at: 'unwritten', why: written.failed } }); return; }
        if (isNow()) put({ step: { at: 'written', data: written.data } });
        if (written.data.folder) await open(written.data.folder, written.data);
      } catch (error) {
        if (isNow()) put({ step: { at: 'unwritten', why: said(error) } });
      }
    },
    open: async () => { if (shown.step.at === 'written') await open(shown.step.data.folder, shown.step.data); },
  };
}

const lastPart = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
const apps = (count: number) => `${count} ${count === 1 ? 'app' : 'apps'}`;
const FEW = 3;
/** So many names as a person reads at once. */
const some = (names: readonly string[]) => joinPhrases(names.length <= FEW + 1 ? names : [...names.slice(0, FEW), `${names.length - FEW} others`]);

/** The facts that the person agrees to. */
function PrivateFacts({ data }: { data: ExtractSettingsData }) {
  const { found, possible, unknown, passwords } = privateFacts(data);
  const cloud = data.warnings?.find(({ code }) => code === 'cloud_folder');
  const facts = [
    found.length > 0 && `Endstate found a login in the files of ${some(found)}`,
    possible.length > 0 && `The files of ${some(possible)} can hold a password or a key`,
    unknown.length > 0 && `Endstate knows of no login in the files of ${found.length + possible.length > 0 && unknown.length > FEW ? `the other ${apps(unknown.length)}` : some(unknown)}, but cannot be sure`,
    passwords > 0 && `${passwords === 1 ? '1 setting stays' : `${passwords} settings stay`} out, because ${passwords === 1 ? 'it' : 'they'} can hold a password`,
    cloud && asLine(engineSentence(cloud.message)),
    'A guide in the folder, READ ME.txt, says where each file was',
    'Read the files before you give them to another person or to an online assistant',
  ].filter((fact) => typeof fact === 'string');
  return <ul className="mt-4 list-disc space-y-1.5 pl-5 text-left text-[14px] leading-snug text-foreground/85 [overflow-wrap:anywhere]">{facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>;
}

function FolderRow({ folder }: { folder: SettingsFolder }) {
  const button = useRef<HTMLButtonElement>(null);
  const { step, found, isLocked } = folder;
  const name = lastPart(found?.folder ?? '');
  const isNothing = (step.at === 'ready' && found?.data.programs.length === 0) || (step.at === 'written' && !step.data.folder);
  const where = `A new folder “${name}” in your home folder`;
  const [title, says]: [string, string?] = isNothing ? ['Endstate can put none of this in a folder']
    : step.at === 'written' ? [`In “${lastPart(step.data.folder)}” in your home folder`, [amountOf(step.data.programs), isLocked && 'These files have no password', step.cannotOpen && 'The folder could not be opened', 'To take it all back, delete the folder'].filter(Boolean).join('. ')]
      : step.at === 'unread' ? ['Endstate could not look at these settings', asLine(step.why)]
        : step.at === 'unwritten' ? ['The folder could not be made', asLine(step.why)]
          : step.at === 'writing' ? ['Putting them in a folder', where]
            : found ? ['You can have them as ordinary files', where] : ['Looking at these settings'];
  const isStuck = step.at === 'unread' || step.at === 'unwritten';
  return (
    <div data-folder={step.at} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-foreground/[0.05] px-4 py-3">
      <div role="status" className="min-w-0 flex-1 basis-[260px] [overflow-wrap:anywhere]">
        <p className="text-[14.5px] font-semibold">{title}</p>
        {says && <p className={isStuck ? 'text-[13px] text-status-warning' : 'text-[13px] text-muted-foreground'}>{says}</p>}
      </div>
      {isNothing ? null : step.at === 'written' ? <WorkingButton working={false} onClick={() => void folder.open()}>Open the folder</WorkingButton>
        : isStuck ? <WorkingButton working={false} onClick={() => void (step.at === 'unread' ? folder.look() : folder.write())}>Try again</WorkingButton>
          : <WorkingButton ref={button} working={step.at !== 'ready' && step.at !== 'asks'} onClick={folder.ask}>Put them in a folder</WorkingButton>}
      {found && (
        <Question
          open={step.at === 'asks'} onClose={folder.leave} from={() => button.current} className="tone-setup"
          title="Put these settings in a folder?"
          text={isLocked ? 'Your save has a password, but these files open without one and can hold private data' : 'These files open without a password and can hold private data'}
          list={<PrivateFacts data={found.data} />}
        >
          <SideButton onClick={folder.leave}>Cancel</SideButton>
          <SideButton onClick={() => void folder.write()}>Put them in a folder</SideButton>
        </Question>
      )}
    </div>
  );
}

function NotChecked({ folder, isAll }: { folder: SettingsFolder; /** Nothing else is known to stay. */ isAll: boolean }) {
  return (
    <div data-not-checked className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-foreground/[0.05] px-4 py-3">
      <div role="status" className="min-w-0 flex-1 basis-[260px]">
        <p className="text-[14.5px] font-semibold">Endstate could not check which apps are on this computer</p>
        <p className="text-[13px] text-status-warning">{isAll ? 'Settings can stay in the save' : 'Settings of more apps can stay in the save'}</p>
      </div>
      {folder.step.at === 'ready' && <WorkingButton working={false} onClick={() => void folder.look()}>Check again</WorkingButton>}
    </div>
  );
}

function StaysInSave({ facts, names, folder }: StaysProps) {
  const { list } = saveStays(facts, names, folder?.found?.data);
  return (
    <div className="space-y-4">
      {folder && !folder.found?.hasLeftOut && (list.length > 0 || !folder.found) && <FolderRow folder={folder} />}
      {folder?.found && isUnchecked(folder.found.data) && <NotChecked folder={folder} isAll={list.length === 0} />}
      <NewsList list={list} />
    </div>
  );
}

const first = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** The one sentence about them. Only the answer of the engine has a number, and the folder gets just these. */
function staysText({ facts, folder, isAfterRun }: StaysProps, { list, own }: StaysView): string {
  const count = list.length - own;
  const isKeptOnly = count > 0 && own === 0 && facts.notHere.length === 0 && facts.staying.length > 0 && facts.staying.every(({ reason }) => reason === 'kept_only')
    && (!folder?.found || folder.found.data.programs.every(({ reasons }) => reasons.every(({ reason }) => reason === 'kept_only')));
  if (isAfterRun && isKeptOnly) return `Keep this save: it has files of ${count === 1 ? list[0].name : folder?.found ? apps(count) : 'some apps'} that a setup does not bring back`;
  const counted = countedStays({ list, own });
  const what = folder?.found || (!folder && count === 0) ? counted.what
    : count === 1 && own === 0 ? `some settings of ${list[0].name}` : count === 0 && own === 1 ? counted.what : 'some settings';
  const { isOne } = counted;
  return isAfterRun ? `Keep this save: ${what} ${isOne ? 'stays' : 'stay'} in it` : `${first(what)} ${isOne ? 'stays' : 'stay'} in the save`;
}

interface StaysProps { facts: StaysFacts; names: ReadonlyMap<string, string>; folder?: SettingsFolder; /** The setup ran, so the save can be the only copy. */ isAfterRun?: boolean }

const NOT_CHECKED = (isAfterRun?: boolean) => (isAfterRun ? 'Keep this save: Endstate could not check whether settings stay in it' : 'Endstate could not check whether settings stay in the save');

/** The list as a part of the page, or null when everything comes. */
export function staysPart(props: StaysProps): SetupPartInfo | null {
  const view = saveStays(props.facts, props.names, props.folder?.found?.data);
  const { folder } = props;
  // The line stays while the person checks again.
  const isOnlyUnchecked = view.list.length === 0 && !!folder && (folder.found ? isUnchecked(folder.found.data) : !!folder.wasUnchecked);
  if (view.list.length === 0 && !isOnlyUnchecked) return null;
  return { id: 'stays', label: STAYS_TITLE, text: isOnlyUnchecked ? NOT_CHECKED(props.isAfterRun) : staysText(props, view), details: { title: STAYS_TITLE, content: <StaysInSave {...props} /> } };
}
