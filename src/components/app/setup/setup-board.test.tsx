import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { SETUP_ROWS, setupRow } from '@/test/setup-rows';
import { TAKE_BACK, type SetupRow } from './rows';
import { additionsPart } from './setup-additions';
import { SetupBoard, type SetupBoardProps } from './setup-board';
import { additionsView, tickAdditions, type AdditionChoices } from '@/lib/additions';

const board = (props: Partial<SetupBoardProps> = {}) => {
  const all: SetupBoardProps = {
    rows: SETUP_ROWS, sub: 'From Studio, saved 14 Dec', system: 'Linux', parts: [], onTick: vi.fn(), onChoose: vi.fn(), onWalk: vi.fn(), onChoices: vi.fn(), onStart: vi.fn(), ...props,
  };
  return { ...render(<SetupBoard {...all} />), props: all };
};
const tile = (name: RegExp) => screen.getByRole('button', { name });
const toList = () => userEvent.click(screen.getByRole('button', { name: 'List' }));
const openCount = async (count: RegExp, press: string) => {
  await userEvent.click(screen.getByRole('button', { name: count }));
  await userEvent.click(screen.getByRole('button', { name: press }));
};

describe('a list that the person opened', () => {
  const TOOLS = ['example-a', 'example-b', 'example-c'].map((name) => ({ kind: 'npm', name, status: 'can_install', reason: 'shop_not_asked', shop: 'npm' }));
  function WithTools() {
    const [choices, setChoices] = useState<AdditionChoices>();
    const view = additionsView(TOOLS, choices, () => true);
    const part = additionsPart({ view, onTick: (ids, ticked) => setChoices(tickAdditions(view, choices, ids, ticked)), onSwitch: vi.fn() })!;
    return <SetupBoard rows={SETUP_ROWS} sub="" system="Linux" parts={[part]} onTick={vi.fn()} onChoose={vi.fn()} onWalk={vi.fn()} onChoices={vi.fn()} onStart={vi.fn()} />;
  }

  it.each([['the first tick', () => screen.getByRole('checkbox', { name: 'example-a' })], ['all of them', () => screen.getByRole('button', { name: /^Tick all/ })]])(
    'stays, with the focus in it, when %s turns its line into a switch', async (_says, control) => {
      render(<WithTools />);
      await userEvent.click(screen.getByRole('button', { name: 'See them: 3 tools stay off until you choose them' }));
      const list = screen.getByRole('dialog');
      await userEvent.click(control());
      expect(screen.getByRole('dialog')).toBe(list);
      expect(list).toContainElement(document.activeElement as HTMLElement);
      await userEvent.click(screen.getByRole('checkbox', { name: 'example-b' }));
      expect(screen.getByRole('dialog')).toBe(list);
      await userEvent.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('button', { name: /^See the tools/ })).toHaveFocus();
      expect(screen.getByRole('switch')).toBeChecked();
    });

  it('ties the sentence about the shop to its group', async () => {
    render(<WithTools />);
    await userEvent.click(screen.getByRole('button', { name: /^See them: 3 tools/ }));
    expect(screen.getByRole('group', { name: '3 tools' })).toHaveAccessibleDescription(/Their names go to the public shop/);
  });
});

describe('the setup before a run', () => {
  it('says the same number in the heading, the counts and the button', () => {
    board();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2 apps are ready to install');
    expect(screen.getByRole('button', { name: /^2 ready$/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Install 2 apps' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Choose 2 replacements' })).toBeVisible();
    // Each app of the setup has its tile.
    expect(within(screen.getByRole('group', { name: 'Apps' })).getAllByRole('button')).toHaveLength(SETUP_ROWS.length);
  });

  it('setup-mac: says who asks for the password before an app of Homebrew comes, and only then', () => {
    const title = 'Homebrew may ask for the password of this Mac';
    const first = board({ asksPassword: true });
    expect(screen.getByText(title)).toBeVisible();
    expect(screen.getByText('It is the password you log in with, and Endstate does not see it. You can skip an app')).toBeVisible();
    first.unmount();
    board();
    expect(screen.queryByText(title)).toBeNull();
  });

  it('leads to what comes first when nothing is ready, with no button that cannot be pressed', async () => {
    const at = (group: string) => SETUP_ROWS.filter((row) => row.group === group);
    const onWalk = vi.fn();
    const { unmount } = board({ rows: at('replace'), onWalk });
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Choose 2 replacements' }));
    expect(onWalk).toHaveBeenCalledWith('replace');
    unmount();
    board({ rows: [...at('look'), ...at('behind')] });
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Look at 1 app' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Look at these first');
    expect(screen.getAllByRole('checkbox')).toEqual([screen.getByRole('checkbox', { name: 'Install “Tile Maker”' })]);
  });

  it('has the one-time setup as its button when that is all there is to do', () => {
    board({ rows: SETUP_ROWS.filter(({ group }) => group === 'behind'), setsUp: true });
    expect(screen.getByRole('button', { name: 'Do the one-time setup' })).toBeEnabled();
  });

  it('opens what stands behind a part with the focus on its heading, and not on a control that changes a choice', async () => {
    board({ parts: [{ id: 'settings', text: 'The settings of 2 apps can’t come along', label: 'Settings', details: { title: 'Settings', content: <Button>Leave all out</Button> } }] });
    const opener = screen.getByRole('button', { name: 'See them: The settings of 2 apps can’t come along' });
    await userEvent.click(opener);
    expect(screen.getByRole('heading', { name: 'Settings' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(opener).toHaveFocus();
  });

  it('keeps each tick, switch and answer in its place while the engine looks, and takes no press', async () => {
    const onChange = vi.fn();
    const { props } = board({ busy: true, parts: [{ id: 'settings', text: 'Settings', label: 'Bring back the settings of 2 apps', onChange }] });
    const bring = screen.getByRole('switch', { name: /^Bring back / });
    await userEvent.click(bring);
    expect(bring).toHaveFocus();
    expect(bring).toHaveAttribute('aria-disabled', 'true');
    await toList();
    const tick = screen.getAllByRole('checkbox')[0];
    await userEvent.click(tick);
    expect(tick).toHaveFocus();
    await userEvent.click(screen.getAllByRole('button', { name: /, needs a replacement$/ })[0]);
    const answer = within(screen.getByRole('dialog')).getAllByRole('radio')[0];
    await userEvent.click(answer);
    expect(answer).toHaveFocus();
    for (const change of [onChange, props.onTick, props.onChoose]) expect(change).not.toHaveBeenCalled();
    expect(screen.getByTestId('setup-flow-apply')).toBeDisabled();
  });

  it('says why no run can start', () => {
    board({ obstacle: 'Two apps in this setup have one name.' });
    expect(screen.getByRole('button', { name: 'Install 2 apps' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Two apps in this setup have one name.');
  });

  it('shows the apps of one count, says what they are about, and leads to them in the list', async () => {
    board();
    await userEvent.click(screen.getByRole('button', { name: /^1 to look at first$/ }));
    expect(tile(/^Sound Desk/)).toBeDisabled();
    expect(tile(/^Tile Maker, to look at first/)).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'See where they come from' }));
    expect(screen.getByText('https://packages.example/tiles')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Sound Desk/ })).toBeNull();
    // Escape goes back to the icons, and then ends the filter.
    await userEvent.keyboard('{Escape}');
    expect(tile(/^Sound Desk/)).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(tile(/^Sound Desk/)).toBeEnabled();
  });

  it('has the parts of the system in one group after the apps, and each says its state', async () => {
    board({ rows: [setupRow('one', 'KB1234567', { part: true, group: 'here', ticked: undefined }), setupRow('two', 'KB7654321', { part: true }), setupRow('notes', 'Notes')] });
    await toList();
    const inGroup = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('button', { name: /^(KB|Notes)/ }).map((one) => one.getAttribute('aria-label'));
    expect(inGroup('Ready, 1')).toEqual(['Notes, ready']);
    expect(inGroup('Tools, parts and drivers, 2')).toEqual(['KB1234567, already here', 'KB7654321, ready']);
  });

  it('leads from the icons to the packages and sources of every app', async () => {
    board();
    await userEvent.click(screen.getByRole('button', { name: /^2 ready$/ }));
    await userEvent.click(screen.getByRole('button', { name: 'See them as a list' }));
    expect(screen.getByText('Example.NoteStack.Desktop')).toBeVisible();
  });
});

describe('the list', () => {
  it('has the facts of an app beside its tick, and the tick is read with them', async () => {
    const { props } = board();
    await openCount(/^1 to look at first$/, 'See where they come from');
    const tick = screen.getByRole('checkbox', { name: 'Install “Tile Maker”' });
    expect(tick).not.toBeChecked();
    expect(tick).toHaveAccessibleDescription('Source: https://packages.example/tiles');
    await userEvent.click(tick);
    expect(props.onTick).toHaveBeenCalledWith([SETUP_ROWS[2]], true);
  });

  it('is one stop of the Tab key', async () => {
    board();
    await toList();
    const reachable = within(screen.getByRole('group', { name: 'Apps' })).getAllByRole('button').filter((button) => button.tabIndex === 0 && button.dataset.app);
    expect(reachable).toHaveLength(1);
  });

  it('says why an app stays behind, and has no tick for it', async () => {
    board();
    await openCount(/^1 stays behind$/, 'See why');
    expect(screen.getByText('Linux doesn’t need it.')).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Install “Task Bar Helper”' })).toBeNull();
  });

  it('turns a whole group off and on, but never the group to look at first', async () => {
    const { props } = board();
    await toList();
    await userEvent.click(screen.getByRole('button', { name: 'Turn all off' }));
    expect(props.onTick).toHaveBeenCalledWith([SETUP_ROWS[0], SETUP_ROWS[1]], false);
    expect(within(screen.getByRole('region', { name: 'To look at first, 1' })).queryByRole('button', { name: /all/i })).toBeNull();
  });
});

it('leaves a row in its place when its tick changes, and the focus on it', async () => {
  function Live() {
    const [rows, setRows] = useState<SetupRow[]>(SETUP_ROWS.map((row) => ({ ...row, home: row.group })));
    const onTick = (some: SetupRow[], on: boolean) => setRows((now) => now.map((row) => (some.some(({ key }) => key === row.key) ? { ...row, ticked: on, group: on ? 'ready' : 'out' } : row)));
    return <SetupBoard rows={rows} sub="" system="Linux" parts={[]} onTick={onTick} onWalk={vi.fn()} onChoices={vi.fn()} onStart={vi.fn()} />;
  }
  render(<Live />);
  await toList();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Install “Note Stack”' }));
  const ready = screen.getByRole('region', { name: 'Ready, 1 of 2' });
  expect(within(ready).getByRole('checkbox', { name: 'Install “Note Stack”' })).not.toBeChecked();
  expect(within(ready).getByRole('checkbox', { name: 'Install “Note Stack”' })).toHaveFocus();
  await userEvent.click(within(ready).getByRole('button', { name: 'Turn all on' }));
  expect(screen.getByRole('region', { name: 'Ready, 2' })).toBeVisible();

  await userEvent.click(screen.getByRole('checkbox', { name: 'Install “Tile Maker”' }));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('3 apps are ready to install');
  expect(within(screen.getByRole('region', { name: 'To look at first, 0 of 1' })).getByRole('checkbox', { name: 'Install “Tile Maker”' })).toHaveFocus();
});

it('keeps the page of a count while the person works through it', async () => {
  function Live() {
    const [rows, setRows] = useState<SetupRow[]>(SETUP_ROWS.map((row) => ({ ...row, home: row.group })));
    return <SetupBoard rows={rows} sub="" system="Linux" parts={[]} onTick={([one], on) => setRows((now) => now.map((row) => (row.key === one.key ? { ...row, ticked: on, group: 'ready' } : row)))} onWalk={vi.fn()} onChoices={vi.fn()} onStart={vi.fn()} />;
  }
  render(<Live />);
  await userEvent.click(screen.getByRole('button', { name: /^1 to look at first$/ }));
  await userEvent.click(screen.getByRole('button', { name: 'See where they come from' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Install “Tile Maker”' }));
  expect(screen.queryByRole('checkbox', { name: 'Install “Sound Desk”' })).toBeNull();
  expect(screen.getByRole('button', { name: '0 to look at first' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: '3 ready' }));
  expect(screen.getByRole('checkbox', { name: 'Install “Sound Desk”' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('3 apps are ready to install');
});

describe('the card of an app', () => {
  it('says what each option gives and takes, starts without a choice, and always has "Don’t install"', async () => {
    const { props } = board();
    await userEvent.click(tile(/^Paint Box/));
    const card = screen.getByRole('dialog', { name: 'Paint Box' });
    expect(card).toHaveTextContent('It doesn’t run on Linux');
    expect(card).toHaveTextContent('Your saved brushes stay behind');
    expect(within(card).getAllByRole('radio').map((radio) => radio.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
    await userEvent.click(within(card).getByRole('radio', { name: /^Don’t install/ }));
    expect(props.onChoose).toHaveBeenCalledWith(SETUP_ROWS[3], '');
  });

  it('asks for a licence in words that say so', async () => {
    board();
    await userEvent.click(tile(/^Chat Room/));
    expect(within(screen.getByRole('dialog')).getByRole('radio', { name: /^Accept the licence and install/ })).not.toBeChecked();
  });

  it('has the version and the switch, and leaves the package to the list', async () => {
    const { props } = board();
    await userEvent.click(tile(/^Note Stack/));
    const card = screen.getByRole('dialog', { name: 'Note Stack' });
    expect(card).toHaveTextContent('Version4.2');
    expect(card).not.toHaveTextContent('Example.NoteStack.Desktop');
    expect(card).toHaveTextContent('SettingsCan come along');
    await userEvent.click(within(card).getByRole('switch', { name: 'Install this app' }));
    expect(props.onTick).toHaveBeenCalledWith([SETUP_ROWS[0]], false);
  });

  it('stays open while the app moves to another group', async () => {
    function Live() {
      const [rows, setRows] = useState<SetupRow[]>(SETUP_ROWS);
      const onTick = (some: SetupRow[], on: boolean) => setRows((now) => now.map((row) => (some.includes(row) ? { ...row, ticked: on, group: on ? 'ready' : 'out' } : row)));
      return <SetupBoard rows={rows} sub="" system="Linux" parts={[]} onTick={onTick} onWalk={vi.fn()} onChoices={vi.fn()} onStart={vi.fn()} />;
    }
    render(<Live />);
    await userEvent.click(tile(/^Note Stack/));
    await userEvent.click(screen.getByRole('switch', { name: 'Install this app' }));
    expect(screen.getByRole('switch', { name: 'Install this app' })).not.toBeChecked();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 app is ready to install');
    expect(tile(/^Note Stack, turned off/)).toHaveFocus();
  });
});

describe('settings and what the setup writes itself', () => {
  const parts = (on: boolean, onChange = vi.fn()): SetupBoardProps['parts'] => [
    { id: 'settings', text: '1 app can bring its settings', label: 'Bring back settings', on, onChange, details: { title: 'Settings', see: 'See the settings', content: <p>The settings list</p> } },
    { id: 'own', text: 'This setup writes 2 files itself', label: 'Write the files of this setup', on: false, onChange: vi.fn(), details: { title: 'What this setup writes', see: 'See the files', content: <p>/home/example/a.conf</p> } },
  ];

  it('are off, each with its own switch and list', async () => {
    const onChange = vi.fn();
    board({ parts: parts(false, onChange) });
    expect(screen.getAllByRole('switch').map((control) => control.getAttribute('aria-checked'))).toEqual(['false', 'false']);
    await userEvent.click(screen.getByRole('switch', { name: 'Bring back settings' }));
    expect(onChange).toHaveBeenCalledWith(true);
    await userEvent.click(screen.getByRole('button', { name: 'See the files: This setup writes 2 files itself' }));
    expect(screen.getByRole('dialog', { name: 'What this setup writes' })).toHaveTextContent('/home/example/a.conf');
  });

  it('have no switch when nothing can come along', () => {
    board({ parts: [{ id: 'settings', text: 'No settings can come along', label: 'Bring back settings' }] });
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

it('shows a setup of one app, of none, and of several hundred', () => {
  const { unmount } = board({ rows: [setupRow('a', 'Only One')] });
  expect(screen.getByRole('button', { name: 'Install 1 app' })).toBeEnabled();
  unmount();
  const none = board({ rows: [] });
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('This setup has no apps');
  expect(screen.queryByRole('searchbox')).toBeNull();
  none.unmount();
  board({ rows: Array.from({ length: 400 }, (_, i) => setupRow(`a${i}`, `App ${i}`)) });
  expect(screen.getByRole('button', { name: 'Install 400 apps' })).toBeEnabled();
});

describe('what the look could not find out, or only looks for', () => {
  const names = () => within(screen.getByTestId('step-buttons')).getAllByRole('button').map((one) => one.textContent);
  const unchecked = setupRow('radio', 'Radio Box', { group: 'unchecked', word: 'Could not be checked', lines: [{ label: 'Message', text: 'the package manager is busy' }] });
  const disk = setupRow('disk', 'The Disk', { group: 'look', looksFor: true, ticked: true });

  it('leads to another look when nobody could look at any app, and can still try them', async () => {
    const onPress = vi.fn();
    const onDone = vi.fn();
    board({ rows: [unchecked, { ...unchecked, key: 'other', name: 'Other Box' }], again: { onPress }, onDone });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2 apps could not be checked');
    expect(names()).toEqual(['Check again', 'Install 2 apps']);
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('counts such an app on the button, because the run tries it, and never calls it ready', () => {
    board({ rows: [setupRow('notes', 'Note Stack'), unchecked], again: { onPress: vi.fn() } });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 app is ready to install');
    expect(screen.getByText('Radio Box could not be checked. The setup tries it all the same')).toBeVisible();
    expect(screen.getByRole('button', { name: '1 not checked' })).toBeVisible();
    expect(names()).toEqual(['Install 2 apps', 'Check again']);
  });

  it('is still done when all that is left is a program that the person installs', () => {
    board({ rows: [setupRow('term', 'Term', { group: 'self', ticked: undefined, checksAgain: true })], again: { onPress: vi.fn(), isExtra: true }, onDone: vi.fn() });
    expect(names()).toEqual(['Done', 'Check again']);
  });

  it('starts nothing before the look that failed as a whole', () => {
    board({ rows: [setupRow('notes', 'Note Stack')], again: { onPress: vi.fn(), instead: true } });
    expect(names()).toEqual(['Check again']);
  });

  it('calls nothing ready that cannot start, and says what to do', () => {
    board({
      rows: [setupRow('notes', 'Note Stack', { group: 'out', ticked: false })], other: { text: 'the files of this setup', label: 'Write the files' },
      obstacle: 'Endstate can write the files of a setup only together with an app or with settings. Tick one of them too.',
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Choose what to set up');
    expect(screen.getByRole('button', { name: 'Write the files' })).toBeDisabled();
  });

  it('looks for an app on a network, and neither calls it ready nor installs it', async () => {
    const { unmount } = board({ rows: [disk] });
    expect(names()).toEqual(['Look for 1 app']);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Nothing is ready to install yet');
    unmount();
    board({ rows: [setupRow('notes', 'Note Stack'), disk] });
    expect(names()).toEqual(['Install 1 app']);
    await toList();
    expect(screen.getByRole('checkbox', { name: 'Look for “The Disk”' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Install “The Disk”' })).toBeNull();
  });

  it('names a tick on the card by what it does', async () => {
    board({ rows: [disk, setupRow('scan', 'Scan Tool', { group: 'self' }), setupRow('notes', 'Note Stack')] });
    for (const [app, says] of [[/^The Disk/, 'Look for this app'], [/^Scan Tool/, 'Keep this app in this setup'], [/^Note Stack/, 'Install this app']] as const) {
      await userEvent.click(tile(app));
      expect(within(screen.getByRole('dialog')).getByRole('switch', { name: says })).toBeVisible();
      await userEvent.keyboard('{Escape}');
    }
  });

  it('has no install button beside a replacement when the only app is left out', () => {
    board({ rows: [setupRow('notes', 'Note Stack', { group: 'out', ticked: false }), ...SETUP_ROWS.filter(({ key }) => key === 'paint')], onStart: undefined });
    expect(names()).toEqual(['Choose 1 replacement']);
  });

  it('leaves nothing out with the second press of a double click on "List"', async () => {
    const onTick = vi.fn();
    board({ onTick });
    const list = screen.getByRole('button', { name: 'List' });
    await userEvent.click(list);
    // The browser gives the second press to what now stands under the pointer.
    fireEvent.click(screen.getByRole('button', { name: 'Turn all off' }), { detail: 2 });
    expect(onTick).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Turn all off' }));
    expect(onTick).toHaveBeenCalledOnce();
  });
});

it('shows an app and the one that comes with it as one, and finds it by both names', async () => {
  const onChoose = vi.fn();
  const sketch = setupRow('sketch', 'Sketch Pad', { choice: { title: 'It doesn’t run on Linux', chosen: 'paint', canTakeBack: true, options: [{ id: 'paint', name: 'Paint Box' }] } });
  // So many that the search is there.
  const others = Array.from({ length: 20 }, (_, i) => setupRow(`more${i}`, `More ${i}`));
  const { unmount } = board({ rows: [setupRow('paint', 'Paint Box', { also: [sketch] }), setupRow('notes', 'Notes'), ...others] });
  for (const word of ['paint', 'sketch']) {
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Find an app' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Find an app' }), word);
    expect(tile(/^Paint Box, with “Sketch Pad”/)).toBeEnabled();
    expect(tile(/^Notes/)).toBeDisabled();
  }
  unmount();
  board({ rows: [setupRow('paint', 'Paint Box', { also: [sketch] })], onChoose });
  expect(within(screen.getByRole('group', { name: 'Apps' })).getAllByRole('button')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Install 1 app' })).toBeVisible();
  await userEvent.click(tile(/^Paint Box, with “Sketch Pad”/));
  expect(within(screen.getByRole('dialog')).getByText('For “Sketch Pad” you chose Paint Box')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Take the choice for “Sketch Pad” back' }));
  expect(onChoose).toHaveBeenCalledWith(sketch, TAKE_BACK);
});
