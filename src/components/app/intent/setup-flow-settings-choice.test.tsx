import { cleanup } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { looks } from '@/test/fake-look';
import { closeDialog, install, openSetup, openSettings, pageStands, settingsSwitch, startButton } from '@/test/setup-flow';
import type { ApplyAction, ConfigResolution, DestinationChoices } from '@/types';
import { SetupFlow, type SetupPreviewOptions } from './setup-flow';

const profile = { name: 'example', path: '/profiles/example.zip', displayName: 'example', extension: '.zip' as const, isBundle: true };
const SOURCE = 'winget:Vendor.Alpha';

const baseProps = {
  profiles: [profile], onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(), isRunning: false, setupProgress: null, liveAppEvents: [], liveConfigEvents: [],
};

/** Every module of the invented file, by the name on its row. */
const NAMES: Record<string, string> = {
  'apps.alpha': 'Alpha settings', 'apps.beta': 'Beta settings', 'apps.gamma': 'Gamma settings', 'apps.delta': 'Delta settings',
  // The engine has a name only for files that carry no version. This one has a saved set.
  'apps.lost': 'Lost', 'desktop.clock': 'Clock settings',
};

/** Only a part of Alpha runs here: the person takes it, has not chosen yet, leaves it out, or takes another app. */
type Match = 'part' | 'open' | 'skip' | 'alternative';
const waits = (match: Match) => match === 'skip' || match === 'open';

/** Which settings the invented engine can bring back. Alpha goes with its app, and Gamma belongs to another match of it. */
function coming(match: Match): string[] {
  return ['apps.beta', 'apps.delta', 'desktop.clock', ...(waits(match) ? [] : ['apps.alpha']), ...(match === 'alternative' ? ['apps.gamma'] : [])];
}

function preview(options: SetupPreviewOptions, success: boolean) {
  const choices: DestinationChoices = options.destinationChoices ?? {};
  const choice = choices[SOURCE] ?? {};
  const match: Match = 'skip' in choice ? 'skip' : 'alternative' in choice ? 'alternative' : 'allowLossy' in choice ? 'part' : 'open';
  // What the engine says of settings does not depend on the choice to restore them.
  const row = (moduleId: string): ConfigResolution => {
    const comes = coming(match).includes(moduleId);
    return {
      captureId: `capture-${moduleId}`, moduleId, configSetId: moduleId === 'apps.lost' ? 'all' : 'legacy', targetCandidates: [], migrationPath: [], resolvedTargets: [], label: 'Label', message: `Message for ${moduleId}`, remediation: null,
      resolution: moduleId === 'apps.lost' ? 'incompatible' : 'legacy_unverified',
      status: comes ? 'planned' : 'skipped', reason: comes ? null : moduleId === 'apps.lost' ? 'migration_path_missing' : 'target_not_detected',
    };
  };
  const app = (id: string, name: string, more: Partial<ApplyAction> = {}) => ({ id, name, ref: `Vendor.${name}`, driver: 'nix', status: 'to_install', reason: 'missing', ...more }) as ApplyAction;
  return {
    success, error: success ? null : { code: 'PREVIEW_FAILED', message: 'The preview has a problem' },
    installed: 2, alreadyPresent: 0,
    appEvents: [{ app: 'Vendor.Beta', action: 'To install', name: 'Beta', timestamp: 1 }],
    actions: [
      app('alpha', 'Alpha', { status: waits(match) ? 'skipped' : 'to_install', reason: match === 'skip' ? 'excluded_by_profile' : match === 'open' ? 'consent_required' : 'missing', mapping: { sourceId: SOURCE, class: 'lossy', moduleId: 'apps.alpha', suggestions: [{ id: 'other', name: 'Other Alpha' }] } } as Partial<ApplyAction>),
      app('beta', 'Beta'),
    ],
    restoreModulesAvailable: Object.entries(NAMES).filter(([id]) => id !== 'apps.lost').map(([id, displayName]) => ({ id, displayName, entryCount: 1 })),
    // Delta has no saved set: the engine writes its files without one.
    configResolutions: Object.keys(NAMES).filter(id => id !== 'apps.delta').map(row),
    restoreEntries: Object.keys(NAMES).map(module => (module === 'apps.lost'
      ? { type: 'config-set', module, source: `configs/${module}`, captureId: `capture-${module}`, configSetId: 'all' } : { type: 'copy', module, target: `/home/user/.${module}` })),
    destinationChoices: choices,
  };
}

function random(seed: number) {
  let state = seed;
  return (count: number) => {
    state = (state + 0x6D2B79F5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) % count;
  };
}

/** Walks through the review as a person does, and knows from the steps alone what has to be checked. */
async function walk(seed: number, steps: number) {
  const next = random(seed);
  const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
  let failure: 'none' | 'throws' | 'has a problem' = 'none';
  let failsAt = 0;
  const engine = { choices: { [SOURCE]: { allowLossy: true } } as DestinationChoices };
  const onPreview = vi.fn(async (_profile: unknown, options: SetupPreviewOptions) => {
    // The app keeps the choices of a profile, so a preview without them gets the kept ones.
    if (options.destinationChoices) engine.choices = options.destinationChoices;
    // With settings to restore, two looks make one preview. Each of them can fail.
    if (failure !== 'none' && failsAt-- === 0) {
      const now = failure;
      failure = 'none';
      if (now === 'throws') throw new Error('No preview');
      return preview({ ...options, destinationChoices: engine.choices }, false);
    }
    return preview({ ...options, destinationChoices: engine.choices }, true);
  });
  let refuse = false;
  const onApply = vi.fn(async () => {
    if (refuse) throw new Error('The engine refuses this run');
    return { installed: 2, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [] };
  });
  renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} onApply={onApply as never} />);

  let match: Match = 'part';
  let on = false;
  const removed = new Set<string>();
  const added = new Set<string>();
  const trail: string[] = [];
  const offered = () => coming(match);
  const checked = () => offered().filter(id => (id.startsWith('desktop.') ? added.has(id) : !removed.has(id)));

  const settled = async (failed: typeof failure) => {
    if (failed === 'throws') {
      await screen.findByText('No preview');
      await user.click(screen.getByRole('button', { name: 'Try again' }));
    }
    // After a look with a problem nothing can start, and the main button looks again.
    await (failed === 'has a problem' ? screen.findByRole('button', { name: 'Check again' }) : startButton());
    await waitFor(() => expect(screen.queryByText('Endstate looks at this computer again')).not.toBeInTheDocument());
    await pageStands();
  };
  const look = async () => {
    await openSettings();
    const where = `seed ${seed}: ${trail.join(', ')}`;
    const boxes = Object.entries(NAMES).flatMap(([id, name]) => {
      const box = screen.queryByRole('checkbox', { name: new RegExp(`^${name}`) });
      return box ? [[id, box.getAttribute('aria-checked') === 'true'] as const] : [];
    });
    expect(boxes.map(([id]) => id).sort(), `the boxes after ${where}`).toEqual(on ? offered().sort() : []);
    // Settings that cannot come back say so, and their row stays.
    for (const [id, name] of Object.entries(NAMES)) {
      const row = screen.getAllByText(name)[0];
      if (!offered().includes(id)) expect(row, `${name} after ${where}`).toHaveTextContent(id === 'apps.lost' ? 'They are from another version of the app' : 'No copy of the app was found here');
    }
    expect(boxes.filter(([, is]) => is).map(([id]) => id).sort(), `what is checked after ${where}`).toEqual(on ? checked().sort() : []);
    await closeDialog();
  };
  const toggle = (id: string, to: boolean) => {
    if (to) { removed.delete(id); added.add(id); } else { removed.add(id); added.delete(id); }
  };

  /** Every answer has every row, so the look before the run has nothing new to say. */
  const apply = async () => {
    onApply.mockClear();
    await install();
    await waitFor(() => expect(onApply).toHaveBeenCalled());
  };

  await openSetup('example');
  await settled('none');
  await look();
  for (let step = 0; step < steps; step += 1) {
    const kind = on ? next(7) : 6;
    if (kind <= 1) {
      const id = offered()[next(offered().length)];
      trail.push(`click ${id}`);
      toggle(id, !checked().includes(id));
      await openSettings();
      await user.click(screen.getByRole('checkbox', { name: new RegExp(`^${NAMES[id]}`) }));
      await closeDialog();
    } else if (kind === 2) {
      const apps = offered().filter(id => id.startsWith('apps.'));
      const to = !apps.every(id => checked().includes(id));
      trail.push(to ? 'tick all' : 'leave all out');
      apps.forEach(id => { if (checked().includes(id) !== to) toggle(id, to); });
      await openSettings();
      await user.click(within(screen.getByTestId('config-module-selector')).getByTestId('config-module-toggle-all'));
      await closeDialog();
    } else if (kind <= 4) {
      // From another choice there is a way back to the question, and from the question to a part of the app.
      const matches: Match[] = match === 'open' || match === 'part' ? ['part', 'skip', 'alternative'] : ['open', 'skip', 'alternative'];
      const others = matches.filter(item => item !== match);
      const to = others[next(others.length)];
      failure = (['none', 'throws', 'has a problem'] as const)[next(3)];
      const failed = failure;
      const before = match;
      match = to;
      failsAt = checked().length > 0 ? next(2) : 0;
      match = before;
      trail.push(`match: ${to}, the preview ${failed === 'none' ? 'works' : failed}`);
      await user.click(screen.getByRole('button', { name: /^Alpha, / }));
      if (to === 'open') await user.click(screen.getByRole('button', { name: 'Take this choice back' }));
      else await user.click(screen.getByRole('radio', { name: to === 'skip' ? 'Don’t install' : to === 'part' ? 'Alpha' : 'Other Alpha' }));
      await closeDialog();
      match = to;
      await settled(failed);
      if (failed === 'has a problem') {
        await look();
        trail.push('look again');
        await user.click(screen.getByRole('button', { name: 'Check again' }));
        await settled('none');
      }
    } else if (kind === 5) {
      trail.push('a refused run, and back');
      refuse = true;
      await apply();
      await user.click(await screen.findByRole('button', { name: 'Back to your choices' }));
      refuse = false;
      await settled('none');
    } else {
      on = !on;
      trail.push(on ? 'settings on' : 'settings off');
      // Switched off, no box stays checked by the person, and what they unchecked stays unchecked.
      if (!on) added.clear();
      await user.click(await settingsSwitch());
      await settled('none');
    }
    await look();
  }

  await apply();
  const sent = on ? checked().sort() : [];
  const [, options] = onApply.mock.lastCall as unknown as [unknown, { selectedModules: string[] }];
  expect([...options.selectedModules].sort(), `what is sent after seed ${seed}: ${trail.join(', ')}`).toEqual(sent);
  cleanup();
}

describe('the choice of settings', () => {
  // Alpha is unchecked, its match changes, and the preview fails: the retry used to check it again.
  it.each(Array.from({ length: 16 }, (_, seed) => seed + 1))('keeps what the person unchecked, and offers only what comes back, in walk %i', async (seed) => {
    await walk(seed, 12);
  }, 30_000);
});
