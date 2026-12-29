/** The parts that each flow uses for the same thing: the line below the title, the rows, the counts, the switch and the card of the app at work. */
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen, waitFor, within } from '../../../test/test-utils';
import { Button } from '@/components/ui/button';
import { FactLine } from './fact-line';
import { LeftForYou, MoreForYou, type LeftThing } from './left-for-you';
import { Legend, StepHeading, WorkingButton } from './parts';
import { Question } from './question';
import { SwitchBox } from './switch-box';
import { WorkCard } from './work-card';

const thing = (name: string, more: Partial<LeftThing> = {}): LeftThing => ({ key: name, name, picture: null, says: 'It could not be installed', warns: true, ...more });

describe('the line below the title', () => {
  it('says one fact, and its button acts on it', () => {
    const again = vi.fn();
    renderWithProviders(<StepHeading step="ready" sub={<FactLine warns text="Winget did not answer, so its apps are not in here" act={{ label: 'Look again', onPress: again }} />}>Save 107 apps</StepHeading>);
    expect(screen.getByText('Winget did not answer, so its apps are not in here')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Look again' }));
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('has no button when there is nothing to do', () => {
    renderWithProviders(<FactLine text="From desktop, saved 14 Dec" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the rows "Left for you"', () => {
  it('names each app, says what is the matter and has its button', () => {
    const again = vi.fn();
    renderWithProviders(<LeftForYou things={[thing('Amber Notes', { act: <WorkingButton working={false} onClick={again}>Try again</WorkingButton> })]} />);
    const row = within(screen.getByRole('region', { name: 'Left for you' })).getByRole('listitem');
    expect(row).toHaveTextContent('Amber NotesIt could not be installed');
    fireEvent.click(within(row).getByRole('button', { name: 'Try again' }));
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('is not there when nothing is left', () => {
    renderWithProviders(<LeftForYou things={[]} />);
    expect(screen.queryByRole('region', { name: 'Left for you' })).not.toBeInTheDocument();
  });

  it('keeps the row while Endstate works on it, and then moves the focus to the next one', () => {
    function Page() {
      const [at, setAt] = useState<'rest' | 'work' | 'gone'>('rest');
      const press = (name: string) => <WorkingButton working={at === 'work' && name === 'Amber Notes'} aria-label={`Try again: ${name}`} onClick={() => setAt('work')}>Try again</WorkingButton>;
      return (
        <>
          <LeftForYou things={[...(at === 'gone' ? [] : [thing('Amber Notes', { isWorking: at === 'work', says: at === 'work' ? 'Installing' : 'The download stopped', act: press('Amber Notes') })]), thing('Birch Mail', { act: press('Birch Mail') })]} />
          <Button onClick={() => setAt('gone')}>The work ends</Button>
        </>
      );
    }
    renderWithProviders(<Page />);
    const button = screen.getByRole('button', { name: 'Try again: Amber Notes' });
    button.focus();
    fireEvent.click(button);
    expect(screen.getByRole('status')).toHaveTextContent('Installing');
    expect(button).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'The work ends' }));
    expect(screen.queryByText('Amber Notes')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again: Birch Mail' })).toHaveFocus();
  });

  it('opens the rows that have no room in a card, and gives the focus back', async () => {
    renderWithProviders(<MoreForYou tone="tone-setup" things={[thing('Cobalt Maps'), thing('Drift Files')]} />);
    const more = screen.getByRole('button', { name: 'Show 2 more for you' });
    fireEvent.click(more);
    const card = await screen.findByRole('dialog', { name: 'Left for you' });
    expect(within(card).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Cobalt MapsIt could not be installed', 'Drift FilesIt could not be installed']);
    fireEvent.click(within(card).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(more).toHaveFocus());
  });

  it('has no button for more when every row is in sight', () => {
    renderWithProviders(<MoreForYou tone="tone-setup" things={[]} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the counts', () => {
  const entries = [{ id: 'ready', count: 102, label: 'ready', mark: 'solid' as const }, { id: 'self', count: 1, label: 'to get yourself', mark: 'dashed' as const }];

  it('shows only the apps of a count that is pressed, and all again after a second press', () => {
    const choose = vi.fn();
    const { rerender } = renderWithProviders(<Legend label="In this setup" entries={entries} chosen={null} onChoose={choose} />);
    fireEvent.click(screen.getByRole('button', { name: '102 ready' }));
    expect(choose).toHaveBeenLastCalledWith('ready');
    rerender(<Legend label="In this setup" entries={entries} chosen="ready" onChoose={choose} />);
    expect(screen.getByRole('button', { name: '102 ready' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '102 ready' }));
    expect(choose).toHaveBeenLastCalledWith(null);
  });

  it('says that a number is not known, and never 0', () => {
    renderWithProviders(<Legend entries={[{ id: 'settings', count: null, label: 'with settings', mark: 'soft' }]} chosen={null} onChoose={() => {}} />);
    expect(screen.getByText('–')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the switch in a box', () => {
  const box = { title: 'Bring back the settings of 39 apps', says: 'The ones from 14 Dec. Off until you turn it on' };

  it('is one switch with its name and what it means, and its words can be pressed too', () => {
    const change = vi.fn();
    renderWithProviders(<SwitchBox {...box} on={false} onChange={change} />);
    const one = screen.getByRole('switch', { name: box.title });
    expect(one).toHaveAccessibleDescription(box.says);
    expect(one).not.toBeChecked();
    fireEvent.click(screen.getByText(box.title));
    expect(change).toHaveBeenLastCalledWith(true);
  });

  it('takes no press while the last one is on its way, and keeps its place for the keyboard', () => {
    const change = vi.fn();
    renderWithProviders(<SwitchBox {...box} on busy onChange={change} />);
    const one = screen.getByRole('switch', { name: box.title });
    fireEvent.click(one);
    expect(change).not.toHaveBeenCalled();
    expect(one).not.toBeDisabled();
  });
});

describe('the card of the app at work', () => {
  it('says which app it is and what happens to it', () => {
    renderWithProviders(<WorkCard name="Amber Notes" says="Updating. Windows may ask for your yes" />);
    expect(screen.getByRole('status')).toHaveTextContent('Amber NotesUpdating. Windows may ask for your yes');
  });
});

it('asks one question with the focus on the answer that loses nothing, and gives the focus back', async () => {
  const lose = vi.fn();
  function Page() {
    const [isAsking, setAsking] = useState(false);
    return (
      <>
        <Button id="ask" onClick={() => setAsking(true)}>Save</Button>
        <Question open={isAsking} onClose={() => setAsking(false)} title="desk is already there" text="It was saved today." from={() => document.getElementById('ask')}>
          <Button onClick={() => setAsking(false)}>Keep both</Button>
          <Button onClick={lose}>Replace it</Button>
        </Question>
      </>
    );
  }
  renderWithProviders(<Page />);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const question = screen.getByRole('dialog', { name: 'desk is already there' });
  expect(question).toHaveAccessibleDescription('It was saved today.');
  expect(within(question).getByRole('button', { name: 'Keep both' })).toHaveFocus();
  fireEvent.keyDown(question, { key: 'Escape' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus());
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(lose).not.toHaveBeenCalled();
});
