/**
 * IntentLanding - the start screen (ADR-001)
 *
 * Three doors: "Save this computer", "Set up this computer" and "Manage this computer". Below them stand
 * lines about the daily check and about uploads, when there is something to say.
 *
 * No sidebar. The bar at the top has only what every screen has: the settings and the history.
 */

import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { motion } from 'framer-motion';
import { BrandMark } from '@/components/ui/brand-mark';
import { ChevronRight, HardDrive, Download, MonitorCheck, TriangleAlert, Info, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { prefersReducedMotion, DURATIONS, EASING } from '@/lib/motion';
import { formatCount } from '@/lib/pluralize';
import { cn } from '@/lib/utils';
import type { LastUpdateCheck } from '@/lib/last-update-check';
import { clock } from '@/lib/manage-model';
import type { ScheduleNotice } from '@/lib/schedule-notices';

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
  saveHasSession?: boolean;
  /** The setup that the person left open, with how far it is. */
  openSetup?: { title: string; text: string } | null;
  /** What the daily check and the upload of a saved version report. */
  notices?: ScheduleNotice[];
  onNoticeAct?: (act: NonNullable<ScheduleNotice['act']>) => void;
  /** The door that the person comes back from. It gets the focus. */
  cameFrom?: 'manage' | null;
}

const NOTICE_ACTIONS: Record<NonNullable<ScheduleNotice['act']>, string> = {
  settings: 'Open Settings', 'sign-in': 'Sign in', backup: 'Open backup', manage: 'See them', save: 'Save this computer',
};

const onDay = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });

const DOORS = {
  save: { Icon: HardDrive, frame: 'border-blue-500/30 hover:border-blue-500 hover:shadow-blue-500/10 focus-visible:ring-blue-500/50', tile: 'bg-blue-500/10 group-hover:bg-blue-500/20', icon: 'text-blue-500' },
  setup: { Icon: Download, frame: 'border-green-500/30 hover:border-green-500 hover:shadow-green-500/10 focus-visible:ring-green-500/50', tile: 'bg-green-500/10 group-hover:bg-green-500/20', icon: 'text-green-500' },
  manage: { Icon: MonitorCheck, frame: 'border-manage/30 hover:border-manage hover:shadow-manage/10 focus-visible:ring-manage/50', tile: 'bg-manage/[0.13] group-hover:bg-manage/25', icon: 'text-manage' },
} satisfies Record<string, { Icon: LucideIcon; frame: string; tile: string; icon: string }>;

function Door({ kind, place, title, text, notes = [], spokenNote, disabled, onSelect, focusRef, badge, children }: {
  kind: keyof typeof DOORS;
  place: number;
  title: string;
  text: string;
  /** Short lines about what is behind the door. */
  notes?: string[];
  /** The last of the notes, when only a screen reader needs it. */
  spokenNote?: string;
  disabled: boolean;
  onSelect: () => void;
  focusRef?: Ref<HTMLButtonElement>;
  /** On the corner of the picture. */
  badge?: ReactNode;
  children?: ReactNode;
}) {
  const { Icon, frame, tile, icon } = DOORS[kind];
  const reduced = prefersReducedMotion();
  return (
    <motion.button
      ref={focusRef}
      initial={{ opacity: 0, y: reduced ? 0 : 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0.01 } : { duration: DURATIONS.normal, ease: EASING.easeInOut, delay: 0.1 * place }}
      onClick={onSelect}
      disabled={disabled}
      aria-labelledby={`door-${kind}-title door-${kind}-chip`}
      aria-describedby={`door-${kind}-text${notes.length ? ` door-${kind}-note` : ''}`}
      className={`group relative flex flex-col items-center text-center gap-5 px-3 py-7 lg:gap-6 lg:px-5 lg:py-9 rounded-2xl border-2 transition-all duration-200 motion-reduce:transition-none outline-none ${
        disabled
          ? 'opacity-50 cursor-not-allowed border-border'
          : `${frame} hover:shadow-xl hover:-translate-y-1 active:scale-[0.98] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 focus-visible:ring-2 cursor-pointer`
      }`}
      data-testid={`intent-${kind}`}
    >
      <div className={`relative p-5 rounded-2xl transition-colors duration-200 ${disabled ? 'bg-muted' : tile}`}>
        <Icon className={`h-10 w-10 ${disabled ? 'text-muted-foreground' : icon}`} aria-hidden="true" />
        {badge}
      </div>
      <div className="space-y-2">
        <h2 id={`door-${kind}-title`} className="text-[17px] lg:text-xl font-semibold">{title}</h2>
        <p id={`door-${kind}-text`} className="text-sm text-muted-foreground leading-relaxed max-w-[240px]">{text}</p>
        {notes.length > 0 && <div id={`door-${kind}-note`} className={cn('text-balance text-[13px] tabular-nums', notes.every((note) => note === spokenNote) && 'sr-only')}>{notes.map((note) => <p key={note} className={cn(note === spokenNote && 'sr-only')}>{note}</p>)}</div>}
      </div>
      {children}
    </motion.button>
  );
}

const isToday = (at: string) => new Date(at).toDateString() === new Date().toDateString();

/** Says on a door that work waits behind it. It stands on the edge, as the number of Manage does, so it never meets the icon. */
function WorkChip({ kind, className, children }: { kind: 'save'; className: string; children: string }) {
  return (
    <span id={`door-${kind}-chip`} className={`absolute -top-2.5 right-3 inline-flex h-5 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium text-white ${className}`}>
      {children}
    </span>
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
  saveHasSession,
  openSetup,
  notices = [],
  onNoticeAct,
  cameFrom,
}: IntentLandingProps) {
  const reduced = prefersReducedMotion();
  const disabled = !engineConnected;
  const manageDoor = useRef<HTMLButtonElement>(null);
  const checked = lastUpdateCheck?.count ? `Checked at ${clock(lastUpdateCheck.checkedAt, new Date())}` : undefined;

  useEffect(() => {
    if (cameFrom === 'manage') manageDoor.current?.focus({ preventScroll: true });
  }, [cameFrom]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-7rem)]">
      {/* Title */}
      <motion.div
        initial={{ opacity: 0, y: reduced ? 0 : -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? { duration: 0.01 } : { duration: DURATIONS.normal, ease: EASING.easeInOut }}
        className="text-center mb-8 lg:mb-12"
      >
        <div className="hidden lg:flex justify-center mb-4">
          <BrandMark className="h-14 w-14" />
        </div>
        <h1 className="text-4xl font-bold tracking-tight mb-3">Endstate</h1>
        <p className="text-base text-muted-foreground">
          What would you like to do?
        </p>
      </motion.div>

      <div className={`grid grid-cols-1 gap-4 lg:gap-6 w-full ${canManage ? 'sm:grid-cols-3 max-w-[980px]' : 'sm:grid-cols-2 max-w-2xl'}`}>
        <Door
          kind="save"
          place={1}
          title="Save this computer"
          text="Put your apps and their settings in one file. You can set up another computer from it."
          disabled={disabled}
          onSelect={onSelectSave}
        >
          {saveHasSession && <WorkChip kind="save" className="bg-blue-600">Ready to look at</WorkChip>}
        </Door>

        <Door
          kind="setup"
          place={2}
          title="Set up this computer"
          text="Choose a save, from this computer or another one, to get its apps and settings here."
          disabled={disabled}
          onSelect={onSelectSetup}
        />

        {canManage && (
          <Door
            kind="manage"
            place={3}
            title="Manage this computer"
            text="See all your apps, which ones have an update, and what changed since your last save."
            // Nobody should restart the computer while apps are updated.
            notes={updatingApps ? [`Updating ${formatCount(updatingApps, 'app')}`] : [
              ...(restartLine ? [restartLine] : []),
              ...(checked ? [checked] : []),
            ]}
            // The number is of today, so the door has no word about it. An older one says from when it is.
            spokenNote={lastUpdateCheck && isToday(lastUpdateCheck.checkedAt) ? checked : undefined}
            disabled={disabled}
            onSelect={onSelectManage}
            focusRef={manageDoor}
            badge={!!lastUpdateCheck?.count && (
              <span
                className="absolute -right-2.5 -top-2.5 flex h-7 min-w-7 items-center justify-center rounded-full bg-manage-solid px-2 text-[15px] font-bold tabular-nums text-white"
                data-testid="manage-update-count"
              >
                <span aria-hidden="true">{lastUpdateCheck.count}</span>
                <span id="door-manage-chip" className="sr-only">{formatCount(lastUpdateCheck.count, 'app')} can be updated</span>
              </span>
            )}
          />
        )}
      </div>

      {openSetup && (
        <motion.button
          initial={{ opacity: 0, y: reduced ? 0 : 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0.01 } : { duration: DURATIONS.normal, ease: EASING.easeInOut, delay: 0.3 }}
          onClick={onSelectSetup}
          disabled={disabled}
          data-testid="carry-on"
          className="mt-5 flex w-full max-w-[672px] cursor-pointer items-center gap-4 rounded-2xl border-2 border-green-500/50 bg-green-500/[0.07] px-5 py-4 text-left outline-none transition-colors hover:bg-green-500/[0.13] focus-visible:ring-2 focus-visible:ring-green-500/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="min-w-0 flex-1 break-words">
            <span className="block text-[15px] font-semibold leading-snug">{openSetup.title}</span>
            {openSetup.text && <span className="block text-[13px] tabular-nums text-muted-foreground">{openSetup.text}</span>}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </motion.button>
      )}

      {notices.length > 0 && (
        <ul className="mt-6 lg:mt-8 flex max-w-[720px] flex-col gap-2 text-sm" data-testid="schedule-notices">
          {notices.map(({ id, tone, text, at, act }) => (
            <li key={id} className="flex items-start gap-2.5" data-testid={`schedule-notice-${id}`} title={at && !Number.isNaN(Date.parse(at)) ? `Checked on ${onDay(at)}` : undefined}>
              {tone === 'warn'
                ? <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                : <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
              <span className={tone === 'warn' ? undefined : 'text-muted-foreground'}>
                {text}
                {act && onNoticeAct && (
                  <>
                    {'. '}
                    <Button variant="link" size="inline" className="font-medium text-foreground underline" onClick={() => onNoticeAct(act)}>{NOTICE_ACTIONS[act]}</Button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
