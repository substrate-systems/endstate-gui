/** "Try again" beside a result. The result stays in sight, and only its rows say what happens to them. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ApplyRestoreOptions } from '@/types';
import type { AppEvent } from '@/lib/apply-utils';
import { allEntries } from '@/lib/join-apps';
import { appModuleKey } from '@/lib/settings-kind';
import type { SetupChoices } from '@/lib/setup-choices';
import { fileOf, problemOf, setupScreen, type Look, type SetupAnswer, type SetupScreen } from '@/lib/setup-look';
import { asLine } from '@/lib/setup-text';
import type { ApplyResult, SetupPreviewOptions } from '../intent/setup-flow';
import { comesAlong, waitsForClose, type AppRow } from './app-rows';
import { progressRows } from './run-rows';
import { afterBoth, offerNow, partOf, scopeOf, withNews, type SecondTry } from './second-try';
import { appKey, settingsKey, type TryAgain, type TryState } from './setup-result';

/** So long "Installed" stands in the row before it goes, so that a person can read it. */
const READ_MS = 1100;

const FAILED: ReadonlySet<string> = new Set(['failed', 'rolled_back', 'rollback_failed', 'skipped']);
/** Every app and all settings of the second try are in. */
function isAllIn({ actions, settings = [], configResolutions = [], success, error }: ApplyResult, { ids, modules }: SecondTry): boolean {
  const keys = new Set(modules.map(appModuleKey));
  const theirs = [...settings, ...configResolutions].filter(({ moduleId }) => keys.has(appModuleKey(moduleId)));
  return success !== false && !error && !(allEntries(actions) ?? []).some(({ id, status }) => ids.has(id) && FAILED.has(status)) && !theirs.some(({ status }) => FAILED.has(status));
}

interface Input {
  look: (Look<SetupAnswer & Pick<ApplyRestoreOptions, 'destinationChoicesPath'>>) | null;
  shown: SetupScreen | null;
  choices: SetupChoices;
  finished: ApplyResult | null;
  rows: readonly AppRow[];
  liveAppEvents: readonly AppEvent[];
  /** Waits for its turn. False when the person left meanwhile. */
  startLook: () => { isActive: () => boolean; turn: Promise<void> | null; ends: () => void };
  onPreview: (options: SetupPreviewOptions) => Promise<SetupAnswer & { destinationChoicesPath?: string; error?: { message: string } | null }>;
  onApply: (options: ApplyRestoreOptions) => Promise<ApplyResult>;
  onResult: (result: ApplyResult) => void;
  /** Something changed since the run, so the person has to see the whole setup first. */
  onOther: () => void;
}

type Working = { keys: string[]; step: 'look' | 'run' | 'done'; apps: AppRow[] };

export function useSecondTry({ look, shown, choices, finished, rows, liveAppEvents, startLook, onPreview, onApply, onResult, onOther }: Input) {
  const [working, setWorking] = useState<Working | null>(null);
  const [said, setSaid] = useState<ReadonlyMap<string, string>>(new Map());
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Another result has other rows.
  const run = finished?.earlierRunIds?.[finished.earlierRunIds.length - 1] ?? finished?.stateRunId;
  useEffect(() => { setSaid(new Map()); }, [run]);

  const tries = useMemo((): TryState => {
    if (!working) return { working: new Map(), said };
    const { step, apps, keys } = working;
    const progress = step === 'run' ? progressRows(apps, liveAppEvents) : [];
    const isAtSettings = liveAppEvents[liveAppEvents.length - 1]?.kind === 'restore';
    const now = (key: string): string => {
      if (step === 'look') return 'Endstate looks at this computer';
      const app = apps.find((row) => appKey(row.key) === key);
      if (step === 'done') return app ? 'Installed' : 'Its settings are in';
      const live = app && progress.find((row) => row.key === app.key);
      if (!app || isAtSettings) return 'Putting its settings in';
      return live?.state === 'busy' && live.word ? live.word : 'Getting ready';
    };
    return { working: new Map(keys.map((key) => [key, now(key)])), said, isDone: step === 'done' };
  }, [working, said, liveAppEvents]);

  const tryAgain = async ({ apps: asked = [], modules = [] }: TryAgain) => {
    const old = finished?.scope;
    if (!look || !shown || !finished || !old) return;
    const apps = rows.filter(({ key }) => asked.some((row) => row.key === key));
    const part = partOf(apps, modules, old, shown.settings);
    const scope = scopeOf(part, old, look.answer, shown.settings);
    // The one-time setup needs a yes of its own, and that has its place before a run.
    if (!scope || finished.dryRun || shown.backendSetup.state !== 'none') return onOther();
    const keys = [...apps.map(({ key }) => appKey(key)), ...modules.map(settingsKey)];
    const end = (text?: string) => {
      setSaid((now) => new Map([...now].filter(([key]) => !keys.includes(key)).concat(text ? keys.map((key) => [key, text]) : [])));
      setWorking(null);
    };
    setWorking({ keys, step: 'look', apps });
    const { isActive, turn, ends } = startLook();
    try {
      if (turn) await turn;
      const answer = await onPreview({ scope, file: fileOf(look.answer) });
      if (!isActive()) return;
      if (answer.success === false) return end(asLine(answer.error?.message ? `Endstate could not look. ${answer.error.message}` : 'Endstate could not look at this computer'));
      const isTheirs = ({ id }: { id: string }) => part.modules.some((module) => appModuleKey(module) === appModuleKey(id));
      const settings = setupScreen({ answer, scope }, choices).settings.filter(isTheirs);
      const offer = part.ids.size > 0 ? offerNow(part, look.answer, answer) : 'here';
      if (offer === 'other' || settings.some((row) => row.ticked && (row.needsVersion || row.clashes))) {
        setWorking(null);
        return onOther();
      }
      if (offer === 'same') return end('Endstate did not find it here yet');
      const ready = settings.some(comesAlong);
      if (offer === 'here' && !ready) {
        if (part.ids.size > 0) onResult(withNews(finished, answer.actions, part.ids));
        return end(part.ids.size > 0 ? undefined
          : settings.some(waitsForClose) ? 'It is still open. Close it first'
            : settings.some(({ needsStart }) => needsStart) ? 'It was not opened yet. Open it once and close it' : 'Endstate found nothing that it can put in now');
      }
      setWorking({ keys, step: 'run', apps });
      const again = await onApply({
        ...scope,
        manifestHash: answer.manifestHash,
        ...(answer.destinationChoicesPath ? { destinationChoicesPath: answer.destinationChoicesPath } : {}),
        ...(settings.length > 0 ? { restoreModulesAvailable: settings.map(({ id, displayName }) => ({ id, displayName })) } : {}),
        ...(answer.configModuleMap ? { configModuleMap: answer.configModuleMap } : {}),
      });
      const result = afterBoth(finished, again, part);
      if (!isAllIn(again, part)) {
        onResult(result);
        return end();
      }
      setWorking({ keys, step: 'done', apps });
      await new Promise<void>((resolve) => { timer.current = window.setTimeout(resolve, READ_MS); });
      onResult(result);
      end();
    } catch (error) {
      if (isActive()) end(asLine(problemOf(error, 'This did not finish. A part of it may be done').message));
    } finally {
      ends();
    }
  };

  return { tries, tryAgain, isTrying: working !== null };
}
