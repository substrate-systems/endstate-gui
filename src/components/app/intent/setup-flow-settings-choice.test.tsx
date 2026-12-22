import { cleanup } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import type { ApplyAction, ConfigResolution, DestinationChoices } from '@/types';
import { SetupFlow, type SetupPreviewOptions } from './setup-flow';

const profile = { name: 'example', path: '/profiles/example.zip', displayName: 'example', extension: '.zip' as const, isBundle: true };
const SOURCE = 'winget:Vendor.Alpha';

const baseProps = {
  profiles: [profile], onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(), isRunning: false, setupProgress: null, liveAppEvents: [], liveConfigEvents: [],
};

/** Every module of the invented file, by the name on its box. Delta and Lost are in the engine's list all the time. */
const NAMES: Record<string, string> = {
  'apps.alpha': 'Alpha settings', 'apps.beta': 'Beta settings', 'apps.gamma': 'Gamma settings', 'apps.delta': 'Delta settings',
  'apps.lost': 'Lost settings', 'desktop.clock': 'Clock settings',
};

type Match = 'default' | 'skip' | 'alternative';

/** Which settings the invented engine can bring back. Alpha goes with its app, and Gamma belongs to another match of it. */
function coming(match: Match): string[] {
  return ['apps.beta', 'apps.delta', 'desktop.clock', ...(match === 'skip' ? [] : ['apps.alpha']), ...(match === 'alternative' ? ['apps.gamma'] : [])];
}

function preview(options: SetupPreviewOptions, success: boolean) {
  const choices: DestinationChoices = options.destinationChoices ?? {};
  const choice = choices[SOURCE] ?? {};
  const match: Match = 'skip' in choice ? 'skip' : 'alternative' in choice ? 'alternative' : 'default';
  const on = options.restoreIntent === 'apps-and-settings';
  const row = (moduleId: string): ConfigResolution => {
    const no = moduleId === 'apps.lost' ? 'migration_path_missing' : moduleId === 'apps.gamma' ? 'target_not_detected' : 'restore_filtered';
    const comes = coming(match).includes(moduleId);
    return {
      captureId: `capture-${moduleId}`, moduleId, configSetId: 'all', targetCandidates: [], migrationPath: [], resolvedTargets: [], label: 'Label', message: `Message for ${moduleId}`, remediation: null,
      resolution: moduleId === 'apps.lost' && on ? 'incompatible' : 'legacy_unverified',
      status: on && comes ? 'planned' : 'skipped', reason: on ? (comes ? null : no) : no === 'restore_filtered' && !comes ? no : 'restore_not_enabled',
    };
  };
  const app = (id: string, name: string, more: Partial<ApplyAction> = {}) => ({ id, name, ref: `Vendor.${name}`, driver: 'nix', status: 'to_install', reason: 'missing', ...more }) as ApplyAction;
  return {
    success, error: success ? null : { code: 'PREVIEW_FAILED', message: 'The preview has a problem' },
    installed: 2, alreadyPresent: 0,
    appEvents: [{ app: 'Vendor.Beta', action: 'To install', name: 'Beta', timestamp: 1 }],
    actions: [
      app('alpha', 'Alpha', { status: match === 'skip' ? 'skipped' : 'to_install', mapping: { sourceId: SOURCE, class: 'exact', moduleId: 'apps.alpha', suggestions: [{ id: 'other', name: 'Other Alpha' }] } } as Partial<ApplyAction>),
      app('beta', 'Beta'),
    ],
    restoreModulesAvailable: Object.entries(NAMES).map(([id, displayName]) => ({ id, displayName, entryCount: 1 })),
    // Delta has no row: the engine wrote its files without one, and its list is the only word on it.
    configResolutions: Object.keys(NAMES).filter(id => id !== 'apps.delta').map(row),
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
  const engine = { choices: {} as DestinationChoices };
  const onPreview = vi.fn(async (_profile: unknown, options: SetupPreviewOptions) => {
    // The app keeps the choices of a profile, so a preview without them gets the kept ones.
    if (options.destinationChoices) engine.choices = options.destinationChoices;
    const now = failure;
    failure = 'none';
    if (now === 'throws') throw new Error('No preview');
    return preview({ ...options, destinationChoices: engine.choices }, now === 'none');
  });
  let refuse = false;
  const onApply = vi.fn(async () => {
    if (refuse) throw new Error('The engine refuses this run');
    return { installed: 2, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [] };
  });
  renderWithProviders(<SetupFlow {...baseProps} onPreview={onPreview as never} onApply={onApply as never} />);

  let match: Match = 'default';
  let on = false;
  const removed = new Set<string>();
  const added = new Set<string>();
  const trail: string[] = [];
  const offered = () => coming(match);
  const checked = () => offered().filter(id => (id.startsWith('desktop.') ? added.has(id) : !removed.has(id)));

  const settled = async (failed: typeof failure) => {
    if (failed === 'throws') {
      await screen.findByText('No preview');
      if (on) await user.click(screen.getByRole('button', { name: 'Retry settings preview' }));
      else return false;
    }
    await screen.findByTestId('setup-flow-apply');
    await waitFor(() => expect(screen.queryByText(/^(Checking settings compatibility|Previewing changes)/)).not.toBeInTheDocument());
    return true;
  };
  const look = () => {
    const where = `seed ${seed}: ${trail.join(', ')}`;
    const boxes = Object.entries(NAMES).flatMap(([id, name]) => {
      const box = screen.queryByRole('checkbox', { name: new RegExp(`^${name}`) });
      return box ? [[id, box.getAttribute('aria-checked') === 'true'] as const] : [];
    });
    expect(boxes.map(([id]) => id).sort(), `the boxes after ${where}`).toEqual(on ? offered().sort() : []);
    expect(boxes.filter(([, is]) => is).map(([id]) => id).sort(), `what is checked after ${where}`).toEqual(on ? checked().sort() : []);
  };
  const toggle = (id: string, to: boolean) => {
    if (to) { removed.delete(id); added.add(id); } else { removed.add(id); added.delete(id); }
  };

  await user.click(screen.getByText('example'));
  await settled('none');
  look();
  for (let step = 0; step < steps; step += 1) {
    const kind = on ? next(7) : 6;
    if (kind <= 1) {
      const id = offered()[next(offered().length)];
      trail.push(`click ${id}`);
      toggle(id, !checked().includes(id));
      await user.click(screen.getByRole('checkbox', { name: new RegExp(`^${NAMES[id]}`) }));
    } else if (kind === 2) {
      const apps = offered().filter(id => id.startsWith('apps.'));
      const to = !apps.every(id => checked().includes(id));
      trail.push(to ? 'select all' : 'deselect all');
      apps.forEach(id => { if (checked().includes(id) !== to) toggle(id, to); });
      await user.click(within(screen.getByTestId('config-module-selector')).getByTestId('config-module-toggle-all'));
    } else if (kind <= 4) {
      const matches: Match[] = ['default', 'skip', 'alternative'];
      const to = matches.filter(item => item !== match)[next(2)];
      failure = (['none', 'throws', 'has a problem'] as const)[next(3)];
      const failed = failure;
      trail.push(`match: ${to}, the preview ${failed === 'none' ? 'works' : failed}`);
      await user.click(screen.getByRole('combobox', { name: 'Destination choice for Alpha' }));
      await user.click(await screen.findByRole('option', { name: to === 'default' ? 'Use default match' : to === 'skip' ? 'Skip this app' : 'Other Alpha' }));
      match = to;
      await settled(failed);
      if (failed === 'has a problem') {
        look();
        trail.push('retry');
        await user.click(screen.getByRole('button', { name: 'Retry settings preview' }));
        await settled('none');
      }
    } else if (kind === 5) {
      trail.push('a refused run, and back');
      refuse = true;
      await user.click(screen.getByTestId('setup-flow-apply'));
      await user.click(await screen.findByRole('button', { name: 'Back to your choices' }));
      refuse = false;
      await settled('none');
    } else {
      on = !on;
      trail.push(on ? 'settings on' : 'settings off');
      // Switched off, no box stays checked by the person, and what they unchecked stays unchecked.
      if (!on) added.clear();
      await user.click(screen.getByRole('radio', { name: on ? 'Install apps and restore settings' : 'Install apps only' }));
      await settled('none');
    }
    look();
  }

  const sent = on ? checked().sort() : [];
  await user.click(screen.getByTestId('setup-flow-apply'));
  await waitFor(() => expect(onApply).toHaveBeenCalled());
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
