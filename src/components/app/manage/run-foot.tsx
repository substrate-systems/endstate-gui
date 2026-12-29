import type { ReactNode } from 'react';
import { LoaderCircle, ShieldQuestion, TriangleAlert } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { formatCount } from '@/lib/pluralize';
import { runningLine, wantsSave } from '@/lib/update-words';
import { leftIn, type UpdateRun } from '@/lib/use-update-run';
import { cn } from '@/lib/utils';
import { GoButton as Main, SideButton as Other } from '../board/parts';

const Quiet = (props: ButtonProps) => <Button variant="link" size="inline" className="text-sm font-normal text-muted-foreground hover:text-foreground" {...props} />;

/** A question of the system may be over already, so it does not look like a warning. */
const TONE = {
  busy: '',
  may_ask: 'rounded-xl border border-manage/50 bg-manage/10 px-3.5 py-2 font-medium',
  look: 'rounded-xl border border-warning/50 bg-warning/10 px-3.5 py-2 font-medium',
};

function Foot({ children }: { children: ReactNode }) {
  return <div data-testid="manage-actions" className="mt-3 flex min-h-11 flex-wrap items-center justify-center gap-x-3 gap-y-2 lg:mt-4 lg:min-h-12">{children}</div>;
}

interface UpdateFootProps {
  /** How many apps can be updated. */
  count: number;
  onUpdate: () => void;
  /** Without a save of this computer. */
  onSave?: () => void;
}

const SaveToo = ({ onSave }: Pick<UpdateFootProps, 'onSave'>) => onSave && <Other onClick={onSave}>Save this computer</Other>;

export function UpdateFoot({ count, onUpdate, onSave }: UpdateFootProps) {
  return (
    <Foot>
      <Main onClick={onUpdate}>Update {formatCount(count, 'app')}</Main>
      <SaveToo onSave={onSave} />
    </Foot>
  );
}

/** Nothing here waits for the person. */
export const DoneFoot = ({ onDone, onSave }: Pick<UpdateFootProps, 'onSave'> & { onDone: () => void }) =>
  <Foot><Main onClick={onDone}>Done</Main><SaveToo onSave={onSave} /></Foot>;

/** Nobody answered, so the next step is to ask again. */
export const AskFoot = ({ onAsk }: { onAsk: () => void }) => <Foot><Main onClick={onAsk}>Ask again</Main></Foot>;

interface PickFootProps {
  /** How many apps can be updated. */
  count: number;
  picked: number;
  onUpdate: () => void;
  onPick: () => void;
  onCancel: () => void;
}

export function PickFoot({ count, picked, onUpdate, onPick, onCancel }: PickFootProps) {
  return (
    <div data-testid="manage-actions">
      <div className="mt-3 flex min-h-11 items-center justify-center lg:mt-4 lg:min-h-12">
        <Main disabled={picked === 0} onClick={onUpdate}>{picked === 0 ? 'Update' : `Update ${formatCount(picked, 'app')}`}</Main>
      </div>
      <div className="mt-2.5 flex min-h-6 items-center justify-center gap-x-8 lg:mt-3">
        {picked < count && <Quiet onClick={onPick}>Pick all {count}</Quiet>}
        <Quiet onClick={onCancel}>Cancel</Quiet>
      </div>
    </div>
  );
}

interface RunFootProps {
  run: UpdateRun;
  /** The apps on this computer, for the name of one that another run updates. */
  apps?: Array<{ source: string; ref: string; name: string }>;
  windows: boolean;
  now: Date;
  onStart: () => void;
  onAgain: () => void;
  onStop: () => void;
  onSave: () => void;
  onClose: () => void;
  /** What a press can repeat after the run. */
  repeat?: { label: string; onPress: () => void };
}

export function RunFoot({ run, apps, windows, now, onStart, onAgain, onStop, onSave, onClose, repeat }: RunFootProps) {
  switch (run.phase) {
    case 'preparing': return null;
    case 'listed': {
      const some = run.plan.apps.some((app) => app.status === 'to_update');
      return <Foot>{some && <Main onClick={onStart}>Update now</Main>}<Other onClick={onClose}>{some ? 'Cancel' : 'Back to your apps'}</Other></Foot>;
    }
    case 'failed': return <Foot><Main onClick={onAgain}>Try again</Main><Other onClick={onClose}>Back to your apps</Other></Foot>;
    case 'ended': return (
      <Foot>
        {repeat ? <><Main onClick={repeat.onPress}>{repeat.label}</Main><Other onClick={onClose}>Done</Other></> : <Main onClick={onClose}>Done</Main>}
        {wantsSave(run) && <Other onClick={onSave}>Save this computer</Other>}
      </Foot>
    );
    case 'running': {
      const { text, tone } = runningLine(run.progress, windows, now, apps);
      return (
        <Foot>
          <p role="status" data-testid="manage-run-line" className={cn('flex min-w-0 max-w-[640px] items-center gap-2.5 text-sm', TONE[tone])}>
            {tone === 'look' && <TriangleAlert className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />}
            {tone === 'may_ask' && <ShieldQuestion className="h-5 w-5 shrink-0 text-manage" aria-hidden="true" />}
            {tone === 'busy' && <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-manage motion-reduce:hidden" aria-hidden="true" />}
            <span className="min-w-0 break-words">{text}</span>
          </p>
          {!run.progress.stop && leftIn(run.progress) > 0 && <Other onClick={onStop}>Stop</Other>}
        </Foot>
      );
    }
  }
}
