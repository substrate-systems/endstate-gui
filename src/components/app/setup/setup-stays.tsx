/** “What stays in the save”: every app of which settings do not come, and the way to get them as ordinary files. */

import { useEffect, useRef, useState } from 'react';
import { engineSentence } from '@/lib/engine-sentence';
import { lockedFileOfRemoved, openedFolderOf, whileOpenedSaveRuns } from '@/lib/opened-saves';
import { joinPhrases } from '@/lib/settings-kind';
import { amountOf, findSettings, privateFacts, saveStays, writeSettings, type ExtractSettings, type ExtractSettingsData, type StaysFacts } from '@/lib/settings-folder';
import { asLine } from '@/lib/setup-text';
import { SideButton, WorkingButton } from '../board/parts';
import { Question } from '../board/question';
import { NewsList } from './news-list';
import type { SetupPartInfo } from './setup-part';

export const STAYS_TITLE = 'What stays in the save';

export interface SettingsFolderActions {
  /** A folder in the home folder of the person that is not there yet. */
  free: (saveName: string) => Promise<string>;
  extract: (save: string, ...args: Parameters<ExtractSettings>) => ReturnType<ExtractSettings>;
  open: (folder: string) => Promise<unknown>;
}

type Step = { at: 'new' | 'looking' | 'ready' | 'asks' | 'writing' } | { at: 'unread' | 'unwritten'; why: string } | { at: 'written'; data: ExtractSettingsData; cannotOpen?: boolean };
interface State { key: string; step: Step; found?: { data: ExtractSettingsData; also: readonly string[]; folder: string } }

export interface SettingsFolder {
  step: Step;
  found?: State['found'];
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
export function useSettingsFolder({ actions, save, name, isAfterRun, leftOut }: { actions?: SettingsFolderActions; save?: string; name: string; isAfterRun: boolean; leftOut: readonly string[] }): SettingsFolder | undefined {
  const key = JSON.stringify([save, isAfterRun, leftOut]);
  const [state, setState] = useState<State>({ key, step: { at: 'new' } });
  const now = useRef(state);
  const put = (next: Partial<State>) => { now.current = { ...now.current, ...next, key }; setState(now.current); };
  /** A late answer about another save, or from before the setup, changes nothing here. */
  const isNow = () => now.current.key === key;
  const shown: State = state.key === key ? state : { key, step: { at: 'new' } };
  if (!actions || save === undefined) return undefined;
  const run: ExtractSettings = (...args) => whileOpenedSaveRuns(save, () => actions.extract(save, ...args));
  const open = async (folder: string, data: ExtractSettingsData) => {
    const cannotOpen = await actions.open(folder).then(() => false, () => true);
    if (isNow()) put({ step: { at: 'written', data, cannotOpen } });
  };
  return {
    step: shown.step, found: shown.found, isLocked: !!openedFolderOf(save),
    look: async () => {
      if (isNow() && !['new', 'unread'].includes(now.current.step.at)) return;
      put({ step: { at: 'looking' }, found: undefined });
      if (lockedFileOfRemoved(save)) return put({ step: { at: 'unread', why: COPY_GONE } });
      try {
        const folder = await actions.free(name);
        const found = await findSettings(run, folder, leftOut);
        if (!isNow()) return;
        put(found.failed !== undefined ? { step: { at: 'unread', why: found.failed } } : { step: { at: 'ready' }, found: { ...found, folder } });
      } catch (error) {
        if (isNow()) put({ step: { at: 'unread', why: said(error) } });
      }
    },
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
function PrivateFacts({ data, later }: { data: ExtractSettingsData; later: readonly string[] }) {
  const { found, possible, unknown, passwords } = privateFacts(data);
  const cloud = data.warnings?.find(({ code }) => code === 'cloud_folder');
  const facts = [
    found.length > 0 && `Endstate found a login in the files of ${some(found)}`,
    possible.length > 0 && `The files of ${some(possible)} can hold a password or a key`,
    unknown.length > 0 && `Endstate knows of no login in the files of ${found.length + possible.length > 0 && unknown.length > FEW ? `the other ${apps(unknown.length)}` : some(unknown)}, but cannot be sure`,
    passwords > 0 && `${passwords === 1 ? '1 setting stays' : `${passwords} settings stay`} out, because ${passwords === 1 ? 'it' : 'they'} can hold a password`,
    later.length > 0 && `The folder also gets the settings of ${some(later)}, which this setup can still bring back`,
    cloud && asLine(engineSentence(cloud.message)),
  ].filter((fact) => typeof fact === 'string');
  return <ul className="mt-4 list-disc space-y-1.5 pl-5 text-left text-[14px] leading-snug text-foreground/85 [overflow-wrap:anywhere]">{facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>;
}

function FolderRow({ folder, later }: { folder: SettingsFolder; later: readonly string[] }) {
  const button = useRef<HTMLButtonElement>(null);
  const { step, found, isLocked } = folder;
  const name = lastPart(found?.folder ?? '');
  const isNothing = (step.at === 'ready' && found?.data.programs.length === 0) || (step.at === 'written' && !step.data.folder);
  const where = `A new folder “${name}” in your home folder`;
  const [title, says]: [string, string?] = isNothing ? ['Endstate can put none of this in a folder']
    : step.at === 'written' ? [`In “${lastPart(step.data.folder)}” in your home folder`, [`${amountOf(step.data.programs)} of ${apps(step.data.programs.length)}`, step.cannotOpen && 'The folder could not be opened', isLocked && 'These files have no password'].filter(Boolean).join('. ')]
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
          list={<PrivateFacts data={found.data} later={later} />}
        >
          <SideButton onClick={folder.leave}>Cancel</SideButton>
          <SideButton onClick={() => void folder.write()}>Put them in a folder</SideButton>
        </Question>
      )}
    </div>
  );
}

interface StaysProps { facts: StaysFacts; names: ReadonlyMap<string, string>; folder?: SettingsFolder }

function StaysInSave({ facts, names, folder }: StaysProps) {
  const { list, later } = saveStays(facts, names, folder?.found?.data);
  const look = useRef(folder?.look);
  look.current = folder?.look;
  // The engine asks the package managers for this, so it waits until somebody wants to see it.
  const isNew = folder?.step.at === 'new';
  useEffect(() => { if (isNew) void look.current?.(); }, [isNew]);
  return (
    <div className="space-y-4">
      {folder && <FolderRow folder={folder} later={later} />}
      <NewsList list={list} />
    </div>
  );
}

/** The list as a part of the page, or null when everything comes. */
export function staysPart(props: StaysProps): SetupPartInfo | null {
  // The engine can know of more apps than the look at the setup did.
  const { list, own } = saveStays(props.facts, props.names, props.folder?.found?.data);
  const count = list.length - own;
  if (list.length === 0) return null;
  const parts = own === 1 ? 'a part of this setup' : `${own} parts of this setup`;
  const stay = own === 1 ? 'stays' : 'stay';
  return {
    id: 'stays', label: STAYS_TITLE, isLow: count > 0,
    text: count === 0 ? `${own === 1 ? 'A part of this setup' : parts} ${stay} in the save` : `Settings of ${apps(count)}${own > 0 ? ` and ${parts}` : ''} stay in the save`,
    details: { title: STAYS_TITLE, content: <StaysInSave {...props} /> },
  };
}
