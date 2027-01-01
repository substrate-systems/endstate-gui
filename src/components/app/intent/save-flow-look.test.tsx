/** Save while the engine looks: what stands there is what the engine said, and nothing else. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '../../../test/test-utils';
import { answerOf, app, module } from '../../../test/save-answer';
import { capture, captureOfMany, looked, openSave, renderSave } from '../../../test/save-flow';
import { forgetKnownApps, noteProgram, rememberApps } from '@/lib/known-apps';
import { SaveFlow } from './save-flow';

const never = () => new Promise<never>(() => {});
const icon = (letter: string) => `data:image/png;base64,${letter.repeat(8)}`;
const event = (name: string) => ({ app: `Example.${name}`, name, action: 'present', driver: 'winget' });
const NOW = new Date(2026, 0, 2, 15, 30);

const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const below = () => document.querySelector('h1 + p')?.textContent;
const tiles = () => Array.from(document.querySelectorAll<HTMLElement>('[data-app]'));
const names = () => tiles().map((tile) => tile.getAttribute('aria-label'));
const marks = () => new Set(tiles().map((tile) => tile.dataset.look));
const count = () => screen.queryByRole('group', { name: 'In this save' })?.textContent ?? null;
const card = () => document.querySelector<HTMLElement>('[data-look-card]');
/** The step, its name and the line below it. */
const stepNow = () => [card()!.dataset.lookCard, ...Array.from(card()!.querySelectorAll('.min-w-0 > .block')).map((line) => line.textContent)];
const pass = (seconds: number) => act(() => { vi.advanceTimersByTime(seconds * 1000); });
/** The names of the installed programs, as they come from the engine. */
const installed = (...programs: Array<{ name: string; icon?: string }>) => act(() => { programs.forEach(noteProgram); vi.advanceTimersByTime(100); });
const rememberAt = (...at: [number, number, number, number, number]) => rememberApps(['Mail', 'Notes'].map((name) => ({ source: 'winget', ref: `Example.${name}`, name })), new Date(...at).toISOString());

beforeEach(() => {
  forgetKnownApps();
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => vi.useRealTimers());

describe('the first look', () => {
  it('save-looking-none: has the box and the step before the first name, and nothing to search in', () => {
    renderSave({ onStartCapture: vi.fn(never) });
    expect([title(), below()]).toEqual(['Finding your apps', 'Nothing on this computer changes']);
    expect(document.querySelector('[data-tray]')).not.toBeNull();
    expect(tiles()).toHaveLength(0);
    expect(stepNow()).toEqual(['apps', 'Looking for your apps', '0 s']);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'List' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('save-looking: has all names at once, bright and uncounted, and their icons come without a move', () => {
    renderSave({ onStartCapture: vi.fn(never) });
    installed({ name: 'Notes' }, { name: 'Driver' }, { name: 'Mail' });
    expect(names()).toEqual(['Driver', 'Mail', 'Notes']);
    expect(marks()).toEqual(new Set(['plain']));
    expect(count()).toBeNull();
    expect(document.querySelectorAll('[data-app] img')).toHaveLength(0);
    installed({ name: 'Mail', icon: icon('A') }, { name: 'Anchor' });
    // A name that comes later stands behind the others, so that none of them moves.
    expect(names()).toEqual(['Driver', 'Mail', 'Notes', 'Anchor']);
    expect(tiles()[1].querySelector('img')).toHaveAttribute('src', icon('A'));
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('counts and marks nothing while the engine still looks for the apps, also when it names some', () => {
    const { props, rerender } = renderSave({ onStartCapture: vi.fn(never) });
    for (const captureStage of [null, 'inventory'] as const) {
      rerender(<SaveFlow {...props} captureStage={captureStage} liveAppEvents={[event('Mail'), event('Notes')]} />);
      expect(count()).toBeNull();
      expect(marks()).not.toContain('busy');
      expect(stepNow()[0]).toBe('apps');
      expect(title()).toBe('Finding your apps');
    }
  });

  it('save-looking-settings: counts the apps that the engine named when it reads their settings', () => {
    const { props, rerender } = renderSave({ onStartCapture: vi.fn(never), captureStage: 'inventory' });
    installed({ name: 'Driver' }, { name: 'Mail' });
    pass(14);
    rerender(<SaveFlow {...props} captureStage="settings" liveAppEvents={[event('Mail'), event('Notes'), event('Notes')]} />);
    expect([title(), below()]).toEqual(['Looking at this computer', 'Nothing on this computer changes']);
    expect(count()).toBe('2 found');
    expect(names()).toEqual(['Mail', 'Notes']);
    expect(marks()).toEqual(new Set(['plain']));
    // The time is that of the whole look.
    expect(stepNow()).toEqual(['settings', 'Reading their settings', '14 s']);
    expect(screen.getByRole('button', { name: 'List' })).toBeVisible();
    // The engine packs what it read. Nothing else begins for a person.
    rerender(<SaveFlow {...props} captureStage="packaging" liveAppEvents={[event('Mail'), event('Notes')]} />);
    expect(stepNow()[1]).toBe('Reading their settings');
  });

  it('does not say that it reads settings when an engine goes straight to the file', () => {
    renderSave({ onStartCapture: vi.fn(never), captureStage: 'packaging', liveAppEvents: [event('Mail')] });
    expect(stepNow()[1]).toBe('Looking for your apps');
    expect(count()).toBeNull();
  });
});

describe('a look after another one', () => {
  it('save-looking-again: has the apps of the last look bright and in their places, with the time of that look', () => {
    rememberAt(2026, 0, 2, 15, 4);
    const { props, rerender } = renderSave({ onStartCapture: vi.fn(never) });
    expect([title(), below()]).toEqual(['Looking at this computer', 'You see your apps from 15:04']);
    expect(names()).toEqual(['Mail', 'Notes']);
    expect(marks()).toEqual(new Set(['plain']));
    expect(count()).toBeNull();
    expect(screen.getByRole('button', { name: 'List' })).toBeVisible();
    installed({ name: 'Anchor' });
    rerender(<SaveFlow {...props} captureStage="settings" liveAppEvents={[event('Notes'), event('Anchor'), event('Zip')]} />);
    expect(names()).toEqual(['Mail', 'Notes']);
    expect(marks()).toEqual(new Set(['plain']));
    expect(count()).toBe('3 found');
  });

  it('says the day of a look that was not today', () => {
    rememberAt(2025, 11, 30, 15, 4);
    renderSave({ onStartCapture: vi.fn(never) });
    expect(below()).toMatch(/^You see your apps from 30 Dec/);
  });
});

describe('how long it takes', () => {
  it('save-looking-long: says after a minute that it still looks, and that the person can go', () => {
    const { props, rerender } = renderSave({ onStartCapture: vi.fn(never) });
    pass(59);
    expect(stepNow()).toEqual(['apps', 'Looking for your apps', '59 s']);
    pass(41);
    expect(stepNow()).toEqual(['apps', 'Still looking for your apps', '1 min 40 s. It goes on when you go back']);
    rerender(<SaveFlow {...props} captureStage="settings" />);
    expect(stepNow()[1]).toBe('Still reading their settings');
  });

  it('goes on with its time while the person is somewhere else', () => {
    const { props, rerender } = renderSave({ onStartCapture: vi.fn(never) });
    pass(10);
    rerender(<SaveFlow {...props} open={false} />);
    pass(10);
    rerender(<SaveFlow {...props} />);
    expect(stepNow()[2]).toBe('20 s');
  });

  it('reads the step to a screen reader once, and never the seconds', () => {
    renderSave({ onStartCapture: vi.fn(never) });
    expect(card()!.closest('[aria-live], [role=status]')).toBeNull();
    const live = Array.from(card()!.querySelectorAll('[aria-live], [role=status]'));
    expect(live.map((one) => one.textContent)).toEqual(['Looking for your apps']);
    const before = live[0].textContent;
    pass(20);
    expect(live[0].textContent).toBe(before);
    expect(stepNow()[2]).toBe('20 s');
  });
});

describe('a look that waits', () => {
  it('save-waiting: says that another run goes first, and then begins its own time', () => {
    const { props, rerender } = renderSave({ onStartCapture: vi.fn(never), waitsFor: 'Waiting for another run of Endstate to finish' });
    expect([title(), below()]).toEqual(['Waiting for another run of Endstate', 'This screen goes on by itself when it is finished']);
    pass(6);
    expect(stepNow()).toEqual(['waits', 'Waiting', '6 s']);
    expect(count()).toBeNull();
    rerender(<SaveFlow {...props} waitsFor={null} />);
    expect(title()).toBe('Finding your apps');
    expect(stepNow()).toEqual(['apps', 'Looking for your apps', '0 s']);
  });

  it('names the update that it waits for', () => {
    renderSave({ onStartCapture: vi.fn(never), waitsFor: 'Waiting for the update of “Mail”, running since 15:20 today' });
    expect([title(), below()]).toEqual(['Waiting for another run of Endstate', 'Waiting for the update of “Mail”, running since 15:20 today']);
  });
});

describe('the end of a look', () => {
  beforeEach(() => vi.useRealTimers());

  it('takes the step away, and has the name of the file and Save in its place', async () => {
    await openSave();
    expect(card()).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeVisible();
  });

  it('asks nothing when the person closes the window during a look', async () => {
    const { mayLeave } = await import('@/components/leave-guard');
    renderSave({ onStartCapture: vi.fn(never) });
    expect(card()).not.toBeNull();
    await expect(mayLeave()).resolves.toBe(true);
  });
});

describe('an app and its settings', () => {
  beforeEach(() => vi.useRealTimers());
  const look = (answer: ReturnType<typeof answerOf>) => ({ onStartCapture: vi.fn().mockResolvedValue(capture(answer)) });

  it('save-app: are one tile when the engine says whose the settings are, also under another name', async () => {
    await openSave(look(answerOf([app('Notes', { moduleIds: ['apps.writing-files'] })], [module('Writing Files', { id: 'apps.writing-files' })])));
    expect(names()).toEqual(['Notes, with settings']);
    expect(title()).toBe('Save 1 app');
  });

  it('are not put together by their name', async () => {
    await openSave(look(answerOf([app('Notes', { moduleIds: [] })], [module('Notes')])));
    expect(names()).toEqual([expect.stringMatching(/^Notes/), expect.stringMatching(/^Settings of Notes/)]);
  });

  it('save-settings-only: stand after all apps when no app on the list owns them, and count as none', async () => {
    const many = captureOfMany(answerOf([app('Notes'), app('Zebra')], [module('Notes'), module('Amber')]));
    await openSave({ onStartCapture: vi.fn().mockResolvedValue(many) });
    expect(names().slice(-1)[0]).toMatch(/^Amber, settings only/);
    expect(title()).toBe('Save 22 apps');
    expect(Array.from(screen.getByRole('group', { name: 'In this save' }).querySelectorAll('button')).slice(-1)[0]).toHaveTextContent(/^1\s*settings only$/);
    fireEvent.click(tiles().slice(-1)[0]);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Amber');
    // The letters in place of an icon are only for the eye.
    expect(within(dialog).getByText('AM').closest('[aria-hidden=true]')).not.toBeNull();
    expect(dialog).toHaveTextContent('Settings without their app');
    expect(dialog).not.toHaveTextContent('Settings of Amber');
  });

  it('have the icon of their program, otherwise letters, and never the sign of system settings', async () => {
    rememberApps([{ source: 'winget', ref: 'Example.Amber', name: 'Amber', icon: icon('B') }]);
    await openSave(look(answerOf([app('Notes')], [module('Amber'), module('Birch')])));
    await looked();
    const [amber, birch] = tiles().slice(-2);
    expect(amber.querySelector('img')).toHaveAttribute('src', icon('B'));
    expect(birch.querySelector('img')).toBeNull();
    expect(birch.querySelector('svg')).toBeNull();
    expect(birch).toHaveTextContent('BI');
  });
});
