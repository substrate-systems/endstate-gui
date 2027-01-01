import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { runEndstateStreaming } from '@/e2e/mock-engine';
import type { ManageScene } from '@/e2e/mock-manage';
import type { SaveScene } from '@/e2e/mock-saves';
import { computerState } from '@/lib/computer-state';
import type { AppSettings } from '@/settings';
import type { SaveSwitch } from './daily-panel';
import { ManageScreen, type ManageScreenProps } from './manage-screen';

const globals = window as any;

beforeEach(() => {
  globals.__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: (settings: AppSettings, command: string, args: string[], ...rest: [any, any]) => {
      asked.push([command, ...args].join(' '));
      return runEndstateStreaming(settings, command, args, ...rest);
    },
  };
});
afterEach(async () => {
  globals.__ENDSTATE_E2E_STEPS__ = false;
  await waitFor(async () => {
    await act(async () => globals.__endstate_e2e_step?.());
    expect(computerState().underWay).toBe(0);
  });
  asked.length = 0;
  for (const key of Object.keys(globals)) if (key.startsWith('__ENDSTATE_') || key.startsWith('__endstate_')) delete globals[key];
});

const asked: string[] = [];
const count = (command: string) => asked.filter((one) => one.startsWith(command)).length;
const SWITCH: SaveSwitch = { on: true, busy: false, onChange: () => {}, daily: { registered: true, interval: 'daily' } };

function open(saves: SaveScene | undefined, { scene = 'usual', slow = false, ...more }: Partial<ManageScreenProps> & { scene?: ManageScene; slow?: boolean } = {}) {
  globals.__ENDSTATE_E2E_MANAGE__ = scene;
  globals.__ENDSTATE_E2E_SAVES__ = saves;
  globals.__ENDSTATE_E2E_STEPS__ = slow;
  const props: ManageScreenProps = {
    settings: {} as AppSettings, open: true, atStart: false, canLookForUpdates: true, canUpdate: false, keepsSaves: saves !== undefined, save: 'C:/saves/example.zip', saveMark: '',
    dailyCheck: null, saveSwitch: saves ? SWITCH : null, onChecked: vi.fn(), onRunning: vi.fn(), onRestarts: vi.fn(), history: false, onHistory: vi.fn(), onSave: vi.fn(), onBack: vi.fn(), ...more,
  };
  const { rerender } = renderWithProviders(<ManageScreen {...props} />);
  return { ...props, set: (later: Partial<ManageScreenProps>) => rerender(<ManageScreen {...props} {...later} />) };
}

/** Waits for the title and the line below it. */
const says = (title: string, below: string | RegExp) => waitFor(() => {
  const heading = document.querySelector('h1')!;
  expect(heading.textContent).toBe(title);
  expect(heading.nextElementSibling?.textContent ?? '').toMatch(below);
  return heading;
});
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('changes that are not in the save', () => {
  it('manage-not-saved: saves them with one press, and takes them back with another', async () => {
    open('off', { slow: true });
    await says('7 apps can be updated', /^8 changes since 1 Jan 2025, 7 not in your save yet Save them$/);
    await press('Save them');
    // The apps stay, without anything of the old look.
    expect(await says('Saving your changes', '')).toHaveFocus();
    expect(document.querySelectorAll('[data-app]').length).toBeGreaterThan(100);
    expect(document.body.textContent).not.toMatch(/changed|can be updated|as you saved/);
    await act(async () => globals.__endstate_e2e_step());
    await says('7 apps can be updated', /^Saved 7 changes Undo$/);
    expect(count('saves refresh --by-hand')).toBe(1);
    // An app that is gone stays in the save, so it is the one change that is left.
    expect(screen.getByRole('button', { name: '1 changed' })).toBeInTheDocument();

    await press('Undo');
    expect(await says('Taking it back', '')).toHaveFocus();
    await act(async () => globals.__endstate_e2e_step());
    await says('7 apps can be updated', /7 not in your save yet Save them$/);
    expect(asked.find((one) => one.startsWith('saves undo'))).toMatch(/^saves undo --id answer-3$/);
  });

  it('offers no "Undo" any more when the person comes back later', async () => {
    const { set } = open('off');
    await says('7 apps can be updated', /Save them$/);
    await press('Save them');
    await says('7 apps can be updated', /Undo$/);
    set({ open: false });
    set({ open: true });
    await says('7 apps can be updated', /^1 change since .*See them$/);
  });

  it('keeps the changes on the screen and says why when nothing could be saved', async () => {
    open('write_failed');
    await says('7 apps can be updated', /Try again$/);
    expect(document.querySelector('h1 + p')).toHaveTextContent('Your changes were not saved: Endstate could not finish its copy of the save. Nothing has changed. A restore would refuse the new save as a whole. Save this computer again. The cause: the entry "notes/theme.ini" is outside the save Try again');
    await press('Try again');
    await says('7 apps can be updated', /Try again$/);
    expect(document.querySelector('h1 + p')!.textContent!.match(/were not saved/g)).toHaveLength(1);
  });
});

describe('changes that Endstate saved by itself', () => {
  it('says so, shows them, and can keep them all', async () => {
    open('on');
    await says('7 apps can be updated', /^8 changes since 1 Jan 2025, 7 already in your save See them$/);
    await press('See them');
    await says('7 apps can be updated', /^These are different from your save of 1 Jan 2025\. 7 of them are already in it Keep them all$/);
    await userEvent.click(document.querySelector<HTMLButtonElement>('[data-app][aria-label$=", new"]')!);
    expect(within(screen.getByRole('dialog')).getByText('Has it already')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await press('Keep them all');
    await says('7 apps can be updated', /^Kept 7 changes Undo$/);
  });
});

describe('a save that is newer than the file of the person', () => {
  const OLDER = 'Only this computer has what changed since your file from 1 Jan 2025. Save this computer';
  /** What the panel of the daily check says of it. */
  const inPanel = async () => {
    await press('Daily check');
    const text = screen.queryByTestId('only-here')?.textContent ?? null;
    await userEvent.keyboard('{Escape}');
    return text;
  };

  it('says so in the panel of the daily check, and is silent after an "Undo"', async () => {
    open('off');
    await says('7 apps can be updated', /Save them$/);
    // The file is as new as the save.
    expect(await inPanel()).toBeNull();
    await press('Save them');
    await says('7 apps can be updated', /^Saved 7 changes Undo$/);
    expect(await inPanel()).toContain(OLDER);
    await press('Undo');
    await says('7 apps can be updated', /Save them$/);
    expect(await inPanel()).toBeNull();
  });

  it('has one button there for a new file', async () => {
    const { onSave } = open('on');
    await says('7 apps can be updated', /7 already in your save See them$/);
    expect(screen.queryByTestId('only-here')).toBeNull();
    await press('Daily check');
    const panel = screen.getByRole('dialog', { name: 'Daily check' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Save this computer' }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says nothing of a file with an engine that keeps no saves', async () => {
    open(undefined);
    await says('7 apps can be updated', /./);
    expect(screen.queryByTestId('only-here')).toBeNull();
  });
});

describe('the panel "Daily check"', () => {
  it('manage-daily: has the one switch, and gives the focus back', async () => {
    const onChange = vi.fn();
    open('on', { saveSwitch: { ...SWITCH, onChange } });
    await says('7 apps can be updated', /./);
    await press('Daily check');
    const panel = screen.getByRole('dialog', { name: 'Daily check' });
    const theSwitch = within(panel).getByRole('switch', { name: 'Keep it up to date' });
    expect(theSwitch).toBeChecked();
    expect(theSwitch).toHaveAccessibleDescription('Once a day, in the copy on this computer. Settings only when you save. New apps are added when you open this screen');
    expect(within(panel).getAllByRole('switch')).toHaveLength(1);
    await userEvent.click(theSwitch);
    expect(onChange).toHaveBeenCalledWith(false);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Daily check' })).toHaveFocus();
  });

  it('asks for a save first when the engine keeps none yet', async () => {
    const { onSave } = open('first', { saveSwitch: { ...SWITCH, on: false } });
    await says('7 apps can be updated', /^8 changes since 1 Jan 2025 See them$/);
    await press('Daily check');
    expect(screen.getByRole('switch')).toBeDisabled();
    await press('Save this computer again first');
    expect(onSave).toHaveBeenCalled();
  });

  it('does not show an unknown switch as off', async () => {
    open('on', { saveSwitch: { ...SWITCH, on: null } });
    await says('7 apps can be updated', /./);
    await press('Daily check');
    expect(screen.getByRole('switch')).toBeDisabled();
    expect(screen.getByText('Endstate could not read whether this is on')).toBeInTheDocument();
  });

  it('asks for the first save when there is none', async () => {
    const { onSave } = open('first', { save: '', saveSwitch: { ...SWITCH, on: false } });
    await says('7 apps can be updated', /^Click any app/);
    await press('Daily check');
    expect(screen.getByRole('switch')).toBeDisabled();
    await press('Save this computer first');
    expect(onSave).toHaveBeenCalled();
  });
});

it('has nothing of it with an engine that keeps no saves', async () => {
  open(undefined);
  await says('7 apps can be updated', /^8 changes since 1 Jan 2025 See them$/);
  await press('See them');
  await says('7 apps can be updated', /^These are different from your save of 1 Jan 2025$/);
  expect(screen.queryByRole('button', { name: 'Daily check' })).toBeNull();
  expect(count('saves')).toBe(0);
});
