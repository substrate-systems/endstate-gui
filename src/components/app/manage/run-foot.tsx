import type { ReactNode } from 'react';
import { LoaderCircle, ShieldQuestion, TriangleAlert } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { formatCount } from '@/lib/pluralize';
import { runningLine, wantsSave } from '@/lib/update-words';
import { leftIn, type UpdateRun } from '@/lib/use-update-run';
import { cn } from '@/lib/utils';

/** A question of the system may be over already, so it does not look like a warning. */
const TONE = {
  busy: '',
  may_ask: 'rounded-xl border border-manage/50 bg-manage/10 px-3.5 py-2 font-medium',
  look: 'rounded-xl border border-warning/50 bg-warning/10 px-3.5 py-2 font-medium',
};

const Main = ({ className, ...props }: ButtonProps) =>
  <Button className={cn('rounded-full bg-manage-solid px-6 text-white ring-0 hover:bg-manage-solid/90', className)} {...props} />;
const Other = ({ className, ...props }: ButtonProps) => <Button variant="secondary" className={cn('rounded-full px-5', className)} {...props} />;

function Foot({ children }: { children: ReactNode }) {
  return <div data-testid="manage-actions" className="flex min-h-10 flex-wrap items-center justify-center gap-x-3 gap-y-2">{children}</div>;
}

interface UpdateFootProps {
  /** How many apps can be updated. */
  count: number;
  onUpdate: () => void;
  onPick: () => void;
}

export function UpdateFoot({ count, onUpdate, onPick }: UpdateFootProps) {
  return (
    <Foot>
      <Main onClick={onUpdate}>Update {formatCount(count, 'app')}</Main>
      {count > 1 && <Other onClick={onPick}>Pick several</Other>}
    </Foot>
  );
}

interface PickFootProps extends UpdateFootProps {
  picked: number;
  onCancel: () => void;
}

export function PickFoot({ count, picked, onUpdate, onPick, onCancel }: PickFootProps) {
  return (
    <Foot>
      <Main disabled={picked === 0} onClick={onUpdate}>{picked === 0 ? 'Update' : `Update ${formatCount(picked, 'app')}`}</Main>
      {picked < count && <Other onClick={onPick}>Pick all {count}</Other>}
      <Other onClick={onCancel}>Cancel</Other>
    </Foot>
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
}

export function RunFoot({ run, apps, windows, now, onStart, onAgain, onStop, onSave, onClose }: RunFootProps) {
  switch (run.phase) {
    case 'preparing': return null;
    case 'listed': {
      const some = run.plan.apps.some((app) => app.status === 'to_update');
      return <Foot>{some && <Main onClick={onStart}>Update now</Main>}<Other onClick={onClose}>{some ? 'Cancel' : 'Back to your apps'}</Other></Foot>;
    }
    case 'failed': return <Foot><Main onClick={onAgain}>Try again</Main><Other onClick={onClose}>Back to your apps</Other></Foot>;
    case 'ended': return <Foot><Main onClick={onClose}>Done</Main>{wantsSave(run) && <Other onClick={onSave}>Save this computer</Other>}</Foot>;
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
