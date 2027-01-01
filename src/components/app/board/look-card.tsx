import { Clock, Search } from 'lucide-react';
import { LONG, secondsInWords, useSecondsSince, type ShownStep } from '@/lib/since';
import { cn } from '@/lib/utils';
import { WorkCard } from './work-card';

/** What a look does now. The engine names the first two, and `waits` is another run or an engine that rests. */
export type LookStep = 'apps' | 'settings' | 'waits';

const SettingsSign = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
    <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
  </svg>
);

const STEPS = {
  apps: { name: 'Looking for your apps', long: 'Still looking for your apps', Sign: Search },
  settings: { name: 'Reading their settings', long: 'Still reading their settings', Sign: SettingsSign },
  waits: { name: 'Waiting', long: 'Waiting', Sign: Clock },
} as const;

/**
 * The step of a look and how long it goes on, with the ring that turns. Nobody knows how long it takes, so nothing here
 * says how far it is. A screen reader hears the step, and not the seconds.
 */
export function LookCard({ step, since, leaves, belowCount = false }: ShownStep<LookStep> & { /** A number stands between the apps and the card. */ belowCount?: boolean }) {
  const seconds = useSecondsSince(since);
  const { name, long, Sign } = STEPS[step];
  const isLong = seconds >= LONG;
  const time = secondsInWords(seconds);
  return (
    <WorkCard
      data-look-card={step}
      reads="name"
      aria-hidden={leaves || undefined}
      className={cn('py-[7px] pl-2.5 pr-4', belowCount ? 'mt-2.5 lg:mt-[22px]' : 'mt-[18px] lg:mt-9', leaves && '!animate-vanish')}
      picture={<span className="tone-save flex h-full w-full items-center justify-center rounded-xl bg-tone/25"><Sign className="h-[22px] w-[22px]" /></span>}
      name={isLong ? long : name}
      says={<span className="tabular-nums">{isLong && step !== 'waits' ? `${time}. It goes on when you go back` : time}</span>}
    />
  );
}
