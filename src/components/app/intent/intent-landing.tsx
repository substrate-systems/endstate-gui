/**
 * IntentLanding - the start screen (ADR-001)
 *
 * Three doors: "Save this computer", "Set up this computer" and "Manage this computer". Below them stands one line for
 * each fact that needs the person, and a setup that waits to be carried on.
 *
 * No sidebar. The bar at the top has only what every screen has: the history and the settings.
 */

import { useEffect, useRef, type Ref } from 'react';
import { BrandMark } from '@/components/ui/brand-mark';
import { ChevronRight, HardDrive, Download, MonitorCheck, type LucideIcon } from 'lucide-react';
import { formatCount } from '@/lib/pluralize';
import { cn } from '@/lib/utils';
import type { LastUpdateCheck } from '@/lib/last-update-check';
import { clock } from '@/lib/manage-model';
import { ownUpdateLine, type OwnUpdateNow } from '@/lib/own-update';
import type { ScheduleNotice } from '@/lib/schedule-notices';
import { FactLine, type Fact } from '../board/fact-line';
import { ARRIVES } from '../board/parts';

interface IntentLandingProps {
  onSelectSave: () => void;
  onSelectSetup: () => void;
  onSelectManage: () => void;
  /** Whether the engine can scan. Without it, the door of Manage is left out. */
  canManage: boolean;
  /** The last look for updates, or null when nobody looked. */
  lastUpdateCheck?: LastUpdateCheck | null;
  /** How many apps are updated now. The run goes on while the person is here. */
  updatingApps?: number;
  /** What the last look at the apps knows about a restart of the computer, or null without one. */
  restartLine?: string | null;
  engineConnected?: boolean;
  /** Starts the engine again. Absent while that goes on. */
  onTryEngineAgain?: () => void;
  saveHasSession?: boolean;
  /** The setup that the person left open, with how far it is. */
  openSetup?: { title: string; text: string; isOver?: boolean } | null;
  /** What the daily check and the upload of a saved version report. */
  notices?: ScheduleNotice[];
  onNoticeAct?: (act: NonNullable<ScheduleNotice['act']>) => void;
  /** A new version of Endstate itself. */
  ownUpdate?: OwnUpdateNow | null;
  /** The door that the person comes back from. It gets the focus. */
  cameFrom?: 'manage' | null;
}

const NOTICE_ACTIONS: Record<NonNullable<ScheduleNotice['act']>, string> = {
  settings: 'Open Settings', 'sign-in': 'Sign in', backup: 'Open backup', manage: 'See them', save: 'Save this computer', history: 'See it', key: 'See it',
};

const onDay = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });

const DOORS = {
  save: { Icon: HardDrive, tone: 'tone-save', title: 'Save this computer', text: 'On your old PC: scan your apps and settings, then save everything as a portable file' },
  setup: { Icon: Download, tone: 'tone-setup', title: 'Set up this computer', text: 'On your new PC: import the saved setup or choose an existing profile to install your apps' },
  manage: { Icon: MonitorCheck, tone: 'tone-manage', title: 'Manage this computer', text: 'Update your apps, and keep your save up to date' },
} satisfies Record<string, { Icon: LucideIcon; tone: string; title: string; text: string }>;

function Door({ kind, work, count, spoken, disabled, onSelect, focusRef }: {
  kind: keyof typeof DOORS;
  /** Work that waits behind the door. It stands on the edge, in the place of the number. */
  work?: string | false | null;
  /** On the corner of the picture. */
  count?: { number: number; words: string };
  /** More about the number, for a screen reader. */
  spoken?: string;
  disabled: boolean;
  onSelect: () => void;
  focusRef?: Ref<HTMLButtonElement>;
}) {
  const { Icon, tone, title, text } = DOORS[kind];
  return (
    // eslint-disable-next-line react/forbid-elements -- a door is a card that is one button, and the Button of the library has the height of a line
    <button
      type="button"
      ref={focusRef}
      onClick={onSelect}
      disabled={disabled}
      aria-labelledby={`door-${kind}-title door-${kind}-more`}
      aria-describedby={`door-${kind}-text${spoken ? ` door-${kind}-spoken` : ''}`}
      className={cn(
        tone,
        'relative flex min-w-0 flex-1 flex-col items-center gap-6 rounded-2xl border-2 border-tone/30 px-2.5 py-6 text-center lg:px-4 lg:py-9',
        'outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-tone',
      )}
      data-testid={`intent-${kind}`}
    >
      <span className="relative rounded-2xl bg-tone/10 p-5 text-tone">
        <Icon className="h-10 w-10" aria-hidden="true" />
        {count && !work && (
          <span className="absolute -right-[9px] -top-[9px] flex h-7 min-w-7 items-center justify-center rounded-full bg-tone-solid px-2 text-[15px] font-bold tabular-nums text-white" data-testid="manage-update-count">
            <span aria-hidden="true">{count.number}</span>
            <span id={`door-${kind}-more`} className="sr-only">{count.words}</span>
          </span>
        )}
      </span>
      <span className="flex flex-col items-center gap-2">
        <span role="heading" aria-level={2} id={`door-${kind}-title`} className="text-[17px] font-semibold leading-[1.4] lg:text-[20px]">{title}</span>
        <span id={`door-${kind}-text`} className="max-w-[240px] text-[14px] leading-[1.6] text-muted-foreground">{text}</span>
        {spoken && <span id={`door-${kind}-spoken`} className="sr-only">{spoken}</span>}
      </span>
      {work && (
        <span id={`door-${kind}-more`} className={cn('absolute inset-x-0 -top-[15px] mx-auto w-fit whitespace-nowrap rounded-full bg-tone-solid px-3.5 text-[13.5px] font-semibold leading-[30px] text-white', ARRIVES)}>{work}</span>
      )}
    </button>
  );
}

export function IntentLanding({
  onSelectSave,
  onSelectSetup,
  onSelectManage,
  canManage,
  lastUpdateCheck,
  updatingApps = 0,
  restartLine = null,
  engineConnected = true,
  onTryEngineAgain,
  saveHasSession,
  openSetup,
  notices = [],
  onNoticeAct,
  ownUpdate,
  cameFrom,
}: IntentLandingProps) {
  const disabled = !engineConnected;
  const manageDoor = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (cameFrom === 'manage') manageDoor.current?.focus({ preventScroll: true });
  }, [cameFrom]);

  const update = ownUpdate && ownUpdateLine(ownUpdate.update);
  const lines: Array<Fact & { id: string; title?: string }> = [
    ...(disabled ? [{ id: 'engine', warns: true, text: 'Endstate cannot use its engine. The settings say why', act: onTryEngineAgain && { label: 'Try again', onPress: onTryEngineAgain } }] : []),
    ...notices.map(({ id, tone, text, at, act }) => ({
      id, text, warns: tone === 'warn',
      title: at && !Number.isNaN(Date.parse(at)) ? `Checked on ${onDay(at)}` : undefined,
      act: act && onNoticeAct && { label: NOTICE_ACTIONS[act], onPress: () => onNoticeAct(act) },
    })),
    ...(update ? [{ id: 'own-update', text: update.text, title: update.title, warns: update.warns, act: update.press ? { label: update.press, onPress: ownUpdate.onPress } : undefined }] : []),
  ];

  return (
    <div className="tone-history flex min-h-full flex-col items-center justify-center px-6 py-3.5 lg:py-6">
      <BrandMark className="mb-4 h-14 w-14 max-lg:!hidden" />
      <h1 className="mb-1.5 text-[28px] font-bold leading-[1.1] tracking-[-0.025em] lg:mb-3 lg:text-[36px]">Endstate</h1>
      <p className="mb-[18px] text-[16px] leading-[19px] text-muted-foreground lg:mb-10">What would you like to do?</p>

      <div className={cn('flex w-full gap-6', canManage ? 'max-w-[980px]' : 'max-w-[672px] lg:gap-8')}>
        <Door kind="save" work={saveHasSession && 'Ready to look at'} disabled={disabled} onSelect={onSelectSave} />
        <Door kind="setup" work={openSetup?.isOver && 'Results ready'} disabled={disabled} onSelect={onSelectSetup} />
        {canManage && (
          <Door
            kind="manage"
            // Nobody should restart the computer while apps are updated.
            work={updatingApps ? `Updating ${formatCount(updatingApps, 'app')}` : restartLine}
            count={lastUpdateCheck?.count ? { number: lastUpdateCheck.count, words: `${formatCount(lastUpdateCheck.count, 'app')} can be updated` } : undefined}
            spoken={lastUpdateCheck?.count ? `Checked at ${clock(lastUpdateCheck.checkedAt, new Date())}` : undefined}
            disabled={disabled}
            onSelect={onSelectManage}
            focusRef={manageDoor}
          />
        )}
      </div>

      {lines.length > 0 && (
        <ul className="mt-6 flex max-w-[720px] flex-col items-center gap-2 text-center text-[15px] leading-snug text-foreground/80" data-testid="start-lines">
          {lines.map(({ id, title, ...fact }) => (
            <li key={id} role="listitem" className={cn('min-h-[27px] text-balance', ARRIVES)} title={title} data-testid={`start-line-${id}`}><FactLine {...fact} /></li>
          ))}
        </ul>
      )}

      {openSetup && !openSetup.isOver && (
        // eslint-disable-next-line react/forbid-elements -- a bar of two lines that is one button, as the doors above
        <button
          type="button"
          onClick={onSelectSetup}
          disabled={disabled}
          data-testid="carry-on"
          className={cn('tone-setup mt-5 flex w-full max-w-[672px] cursor-pointer items-center gap-[18px] rounded-2xl border-2 border-tone/[0.55] bg-tone/[0.08] px-5 py-4 text-left outline-none hover:border-tone focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50', ARRIVES)}
        >
          <span className="min-w-0 flex-1 break-words">
            <span className="block text-[16px] font-semibold leading-snug">{openSetup.title}</span>
            {openSetup.text && <span className="block text-[13.5px] leading-snug tabular-nums text-muted-foreground">{openSetup.text}</span>}
          </span>
          <ChevronRight className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
