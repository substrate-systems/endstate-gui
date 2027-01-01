import { useLayoutEffect, useRef, useState } from 'react';
import { LowButton } from '../board/parts';
import type { EngineExecResult } from '@/lib/engine-exec';
import type { ApplyAction, EndstateEnvelope, EndstateVerifyData, PortableSettingResult } from '@/types';
import { BackendSetupNotice } from '@/components/app/backend-setup-notice';
import { readBackendSetup } from '@/lib/backend-setup';
import { HOME_MANAGER_CONFIGURATION, homeManagerCheckText } from '@/lib/home-manager-item';
import { joinVerifyData, namesakeSources, rowOfCheck } from '@/lib/join-apps';
import { reasonText } from '@/lib/setup-reasons';
import { adviceText, asLine, labelled, plainName, plainSentences, quotedName, withQuotedTexts } from '@/lib/setup-text';
import { HOME_MANAGER_ITEM } from '@/lib/streaming-events';
import { useOneRun } from '@/lib/use-one-run';
import { SetupSettingResults, settingAppName } from '../intent/destination-setup-details';
import { appCount } from './rows';
import { WithCommands } from './with-commands';

type Answer = EngineExecResult<EndstateEnvelope<EndstateVerifyData>>;
type VerifyItem = NonNullable<EndstateVerifyData['results']>[number];

/** How the engine begins when a check of the setup did not pass. What follows is what the setup asked for. */
const CHECKED = /^((?:Command not found|File not found|Unknown verify type|Registry [a-z ]+?): |Registry [a-z ]+? at |Not found at )(.+)$/s;

/** What the check found for an app that did not pass; the passed apps are one count. */
function appVerdict(item: VerifyItem, needsSetup: boolean, action?: ApplyAction): string {
  if (item.type === HOME_MANAGER_ITEM) return homeManagerCheckText(item);
  if (item.reason === 'backend_unavailable') return `Not checked · ${reasonText(item.reason, item.message, needsSetup)}`;
  const [, begins, asked] = CHECKED.exec(item.message ?? '') ?? [];
  const why = asked ? begins + quotedName(asked)
    : withQuotedTexts(item.message, { ...action, id: item.id, ref: item.ref, name: item.name, reason: item.reason, message: item.message }, (text) => reasonText(item.reason, text) || plainSentences(text));
  return item.status === 'skipped' && !why.startsWith('Not checked') ? ['Not checked', why].filter(Boolean).join(' · ') : why || 'Check failed';
}

/** A saved value that this check leaves out each time, so it is no news about the computer. A setup writes it, and does not read it back either. */
const isNeverChecked = ({ type, status, reason }: VerifyItem): boolean => type !== 'app' && status === 'skipped' && reason === 'not_restored';
const uncheckedValues = (count: number): string => (count === 1 ? '1 saved value · Endstate does not check it here' : `${count} saved values · Endstate does not check these here`);

interface SetupCheckProps {
  onVerify: () => Promise<Answer>;
  /** The apps of the run. */
  actions?: ApplyAction[];
  /** The run's settings: a verify row names only its module, and these say which app owns that module. */
  settings?: PortableSettingResult[];
  disabled?: boolean;
}

const MISSING = 'Something is missing';

/** Looks whether what the setup brought is really here. */
export function useSetupCheck({ onVerify, actions, settings, disabled }: SetupCheckProps) {
  const [working, setWorking] = useState(false);
  const [checked, setChecked] = useState<Answer | null>(null);
  const [error, setError] = useState('');
  const oneRun = useOneRun();
  // The answer has the focus, so that a screen reader reads it. The page scrolls to it by itself. Somebody who went on to
  // another part of the page in the meantime keeps their place, and the answer is then only announced.
  const answer = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [isElsewhere, setIsElsewhere] = useState(false);
  useLayoutEffect(() => {
    const at = document.activeElement;
    const wentOn = !!at && at !== document.body && at !== button.current;
    setIsElsewhere(!!checked && wentOn);
    if (checked && !wentOn) answer.current?.focus({ preventScroll: true });
  }, [checked]);
  const verification = checked?.envelope;
  // One check per app, as the run's list has one row per app.
  const joined = verification?.data && joinVerifyData(verification.data, actions);
  const summary = joined?.summary;
  const items = joined?.results;
  const verifiedSetup = readBackendSetup(verification?.data?.warnings);
  // A verify row names its module, so the app that owns that module in this run names the row instead.
  const verifiedSettings = items?.filter(item => item.type === 'setting').map(item => {
    const owner = settings?.find(setting => setting.moduleId === item.name);
    return { ...item, name: (owner && settingAppName(owner, actions)) || item.name };
  });
  /** An app that did not pass, with its source when another app of the run has the same name. */
  const checkName = (item: VerifyItem) => {
    const row = item.type === 'app' && actions ? rowOfCheck(actions, item) : undefined;
    return [
      // A check of a place or a value has no name, and its kind says nothing to a person.
      item.type === HOME_MANAGER_ITEM ? HOME_MANAGER_CONFIGURATION : plainName(item.name, item.id),
      ...(row ? namesakeSources(row, actions!) : []).map(source => labelled('Source', source)),
    ].filter(Boolean).join(' · ');
  };
  const failed = items?.filter(item => item.status === 'fail');
  // Settings have their own list below; every other result that did not pass is named here.
  const unread = items?.filter(isNeverChecked).length ?? 0;
  const unsettled = items?.filter(item => item.type !== 'setting' && item.status !== 'pass' && !isNeverChecked(item));
  const passedOver = Math.max(0, (summary?.skipped ?? 0) - unread);
  /** The checks that there were to do here, and those that Endstate could do. A title says no more than they do. */
  const toDo = summary ? summary.total - unread : 0;
  const isNoneDone = !summary || summary.pass + summary.fail === 0;
  // Only app results count as apps: captured configuration and manifest checks are checks, not apps.
  const passedApps = items?.filter(item => item.type === 'app' && item.status === 'pass').length ?? 0;
  const incomplete = !summary || !items || summary.total !== items.length ||
    summary.total !== summary.pass + summary.fail + (summary.skipped ?? 0);
  const title = !verification ? 'Endstate did not say what it found'
    : verification.error ? 'The check could not run'
    : !verification.success || summary?.fail || failed?.length ? MISSING
    : incomplete || isNoneDone ? 'The check is not complete'
    : passedOver ? `Checked, but ${passedOver} could not be looked at`
    // Not all that a setup brings has a check, for example a file with settings.
    : 'Everything that was checked is here';
  /** The reason for the title, when no line below says it. */
  const why = !verification || verification.error ? undefined
    : incomplete ? 'Endstate did not say how each check ended.'
    : title === MISSING ? (failed?.length ? undefined : 'Endstate did not say what is missing.')
    : summary.total === 0 ? 'There was nothing here that Endstate could check.' : undefined;

  const verify = () => oneRun(async () => {
    setWorking(true);
    setError('');
    setChecked(null);
    try {
      setChecked(await onVerify());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Endstate did not say what it found');
    } finally {
      setWorking(false);
    }
  });

  return {
    button: <LowButton ref={button} disabled={disabled || working} onClick={() => void verify()}>Check it</LowButton>,
    result: (
      <>
        <p role="status" className="sr-only">{isElsewhere ? title : ''}</p>
        {working && <p data-answer role="status" className="mt-2 text-center text-[14px] text-muted-foreground">Looking whether everything is here</p>}
        {error && <p data-answer role="alert" className="mt-2 text-center text-[14px] text-status-danger">{error}</p>}
        {checked && (
          <section ref={answer} data-answer aria-label="Check of this setup" className="mx-auto mt-3 max-h-48 max-w-[640px] space-y-1 overflow-y-auto break-words rounded-2xl border border-border px-4 py-3 text-[13.5px]" tabIndex={0}>
            <p className="text-[14px] font-semibold">{title}</p>
            {why && <p>{why}</p>}
            {summary && toDo > 0 && <p>{summary.pass} of {toDo} checks passed</p>}
            {unsettled?.map((item, index) => (
              <p key={JSON.stringify([item.type, item.id, item.driver, item.ref, index])} title={item.type === HOME_MANAGER_ITEM ? item.message : undefined}><WithCommands text={[checkName(item), appVerdict(item, verifiedSetup.state !== 'none', item.type === 'app' ? rowOfCheck(actions ?? [], item) : undefined)].filter(Boolean).join(' · ')} /></p>
            ))}
            {passedApps > 0 && <p>{appCount(passedApps)} passed</p>}
            {unread > 0 && <p className="text-muted-foreground">{uncheckedValues(unread)}</p>}
            {checked.envelope?.error && <p className="[overflow-wrap:anywhere]">{asLine([checked.envelope.error.message, adviceText(checked.envelope.error.remediation)].filter(Boolean).join(' '))}</p>}
            <SetupSettingResults actions={actions} items={verifiedSettings} />
            <BackendSetupNotice setup={verifiedSetup} shown={items?.filter(({ type, reason }) => type === 'app' && reason === 'backend_unavailable') ?? []} />
          </section>
        )}
      </>
    ),
  };
}
