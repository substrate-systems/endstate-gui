import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SETUP_ROWS } from '@/test/setup-rows';
import type { SetupRow } from './rows';
import { SetupChoiceList } from './setup-choice-list';
import { SetupWalk } from './setup-walk';

const ASKING = SETUP_ROWS.filter((row) => row.choice);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

function Walk({ start = ASKING, onDone = vi.fn(), onChoose = vi.fn() }: { start?: SetupRow[]; onDone?: () => void; onChoose?: (row: SetupRow, id: string) => void }) {
  const [rows, setRows] = useState(start);
  return (
    <SetupWalk
      rows={rows}
      onChoose={(row, id) => { onChoose(row, id); setRows((now) => now.map((other) => (other.key === row.key ? { ...other, choice: { ...other.choice!, chosen: id } } : other))); }}
      onDone={onDone}
    />
  );
}

describe('the choices one at a time', () => {
  it('asks for a choice before it installs one of several, and goes on after it', async () => {
    const onChoose = vi.fn();
    render(<Walk onChoose={onChoose} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What replaces “Paint Box”?');
    expect(screen.getByText('1 of 3')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Choose one first' })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'Colour Desk' }));
    // Marking an option is not the choice.
    expect(onChoose).not.toHaveBeenCalled();
    await press('Use Colour Desk');
    expect(onChoose).toHaveBeenCalledWith(ASKING[0], 'colour-desk');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Install part of “Zip Case”?');
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  const mark = (name: RegExp) => userEvent.click(screen.getByRole('radio', { name }));

  it('marks no option beforehand, also not the only one, and asks for a licence by name', async () => {
    const onChoose = vi.fn();
    render(<Walk start={ASKING.slice(1)} onChoose={onChoose} />);
    expect(screen.getByRole('radio')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Choose one first' })).toBeDisabled();
    await mark(/^Zip Case command line/);
    await press('Use Zip Case command line');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Accept the licence of “Chat Room”?');
    expect(screen.getByRole('radio')).not.toBeChecked();
    await userEvent.click(screen.getByRole('radio'));
    await press('Accept the licence and install');
    expect(onChoose).toHaveBeenLastCalledWith(ASKING[2], 'chat');
  });

  it('can leave an app out, decide later and go back', async () => {
    const onChoose = vi.fn();
    render(<Walk onChoose={onChoose} />);
    await press('Leave it out');
    expect(onChoose).toHaveBeenCalledWith(ASKING[0], '');
    await press('Decide later');
    expect(screen.getByText('3 of 3')).toBeVisible();
    await press('Previous');
    expect(screen.getByText('2 of 3')).toBeVisible();
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  it('starts at the first app without a choice, and ends after the last', async () => {
    const onDone = vi.fn();
    render(<Walk start={ASKING.map((row, i) => (i < 2 ? { ...row, choice: { ...row.choice!, chosen: '' } } : row))} onDone={onDone} />);
    expect(screen.getByText('3 of 3')).toBeVisible();
    await press('Leave it out');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('starts nothing with the second press of a double click', async () => {
    const onChoose = vi.fn();
    render(<Walk start={ASKING.slice(1)} onChoose={onChoose} />);
    await mark(/^Zip Case command line/);
    await userEvent.dblClick(screen.getByRole('button', { name: 'Use Zip Case command line' }));
    // The licence comes next in the same place. Nobody accepts it with the rest of a double click.
    expect(onChoose).toHaveBeenCalledTimes(1);
  });
});

describe('the choices in one list', () => {
  it('ticks nothing beforehand, has the same apps first, and takes only what is ticked', async () => {
    const onUse = vi.fn();
    render(<SetupChoiceList rows={ASKING} onUse={onUse} />);
    expect(screen.getByRole('button', { name: 'Choose one first' })).toBeDisabled();
    const zip = screen.getByRole('checkbox', { name: 'Use Zip Case command line for “Zip Case”' });
    expect(zip).not.toBeChecked();
    expect(screen.getAllByRole('checkbox')[0]).toBe(zip);
    await userEvent.click(zip);
    const paint = screen.getByRole('checkbox', { name: 'Use Colour Desk for “Paint Box”' });
    expect(paint).not.toBeChecked();
    expect(screen.getByText(/Your saved brushes stay behind/)).toBeVisible();
    await userEvent.click(paint);
    await press('Use 2 choices');
    expect(onUse).toHaveBeenCalledWith([[ASKING[1], 'zip-cli'], [ASKING[0], 'colour-desk']]);
  });

  it('leaves the licences to the person, and says so', () => {
    render(<SetupChoiceList rows={ASKING} onUse={vi.fn()} />);
    expect(screen.queryByRole('checkbox', { name: /Chat Room/ })).toBeNull();
    expect(screen.getByText('1 licence is not in this list. You accept it yourself.')).toBeVisible();
  });

  it('lets the person take another option of an app', async () => {
    const onUse = vi.fn();
    render(<SetupChoiceList rows={ASKING.slice(0, 1)} onUse={onUse} />);
    expect(screen.getByRole('button', { name: 'Choose one first' })).toBeDisabled();
    await press('Other option for “Paint Box”');
    const other = screen.getByRole('checkbox', { name: 'Use Light Table for “Paint Box”' });
    // A tick was for the option that was there.
    expect(other).not.toBeChecked();
    await userEvent.click(other);
    await press('Use 1 choice');
    expect(onUse).toHaveBeenCalledWith([[ASKING[0], 'light-room']]);
  });

  it('takes back a choice that was made before and has no tick any more', async () => {
    const onUse = vi.fn();
    const chosen = ASKING.slice(0, 2).map((row) => ({ ...row, choice: { ...row.choice!, chosen: row.choice!.options[0].id } }));
    render(<SetupChoiceList rows={chosen} onUse={onUse} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Use Colour Desk for “Paint Box”' }));
    await press('Use 1 choice');
    expect(onUse).toHaveBeenLastCalledWith([[chosen[1], 'zip-cli'], [chosen[0], null]]);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Use Zip Case command line for “Zip Case”' }));
    await press('Use none of them');
    expect(onUse).toHaveBeenLastCalledWith([[chosen[0], null], [chosen[1], null]]);
  });

  it('says it when two apps get the same new app', () => {
    const twice = [ASKING[0], { ...ASKING[0], key: 'draw', name: 'Draw Box' }];
    render(<SetupChoiceList rows={twice} onUse={vi.fn()} />);
    expect(within(screen.getAllByRole('listitem')[1]).getByText('Same app twice')).toBeVisible();
  });
});
