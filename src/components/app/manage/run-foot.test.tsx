import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen } from '@/test/test-utils';
import type { RunApp } from '@/lib/update-answer';
import type { RunProgress } from '@/lib/use-update-run';
import { RunFoot } from './run-foot';

const paint: RunApp = { key: 'paint', source: 'winget', ref: 'Example.Paint', name: 'Paint', newest: false, status: 'to_update', rebootRequired: false, canRetry: false };
const show = (more: Partial<RunProgress>, apps?: Parameters<typeof RunFoot>[0]['apps']) => renderWithProviders(
  <RunFoot apps={apps} run={{ phase: 'running', chosen: [], progress: { apps: [paint], said: {}, ...more } }} windows now={new Date()} onStart={vi.fn()} onAgain={vi.fn()} onStop={vi.fn()} onSave={vi.fn()} onClose={vi.fn()} />,
);
const stop = () => screen.queryByRole('button', { name: 'Stop' });

describe('the buttons below a run', () => {
  it('can stop it while an app is left', () => {
    show({ current: 'paint' });
    expect(stop()).toBeInTheDocument();
  });

  it('has nothing to stop when each app has its end, or after a stop', () => {
    show({ said: { paint: { status: 'updated' } } });
    expect(screen.getByText('Finishing')).toBeInTheDocument();
    expect(stop()).not.toBeInTheDocument();
    show({ current: 'paint', stop: 'not_told' });
    expect(stop()).not.toBeInTheDocument();
  });

  it('names an app that another run updates as the screen does, also when it is not in this run', () => {
    show({ waiting: { app: { source: 'winget', ref: 'Example.Chat' } } }, [{ source: 'winget', ref: 'Example.Chat', name: 'Harbour Chat' }]);
    expect(screen.getByText('Waiting for the update of “Harbour Chat”')).toBeInTheDocument();
  });
});
