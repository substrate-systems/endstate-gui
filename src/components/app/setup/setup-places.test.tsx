import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Cloud, Monitor } from 'lucide-react';
import { expect, it, vi } from 'vitest';
import { SetupPlaces, type SetupPlace } from './setup-places';

const place = (more: Partial<SetupPlace> = {}): SetupPlace => ({ id: 'here', icon: Monitor, title: 'This computer', note: 'Documents, in the Endstate folder', saves: [], empty: 'Nothing here yet', ...more });

it('names each place, its saves and what a save holds', async () => {
  const onOpen = vi.fn();
  render(<SetupPlaces places={[place({ saves: [{ key: 's', name: 'studio', detail: '12 apps, saved 14 Dec', onOpen }] })]} />);
  await userEvent.click(within(screen.getByRole('region', { name: 'This computer' })).getByRole('button', { name: /studio.*12 apps, saved 14 Dec/ }));
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it('setup-from-empty: says that a place is empty or not ready, and what to do there', async () => {
  const onPress = vi.fn();
  render(<SetupPlaces places={[place({ action: { label: 'Open another file', onPress: vi.fn() } }), place({ id: 'cloud', icon: Cloud, title: 'Endstate Cloud', note: 'Not signed in', empty: 'Sign in to see your saves', action: { label: 'Sign in', onPress } })]} />);
  expect(screen.getByText('Nothing here yet')).toBeVisible();
  expect(within(screen.getByRole('region', { name: 'Endstate Cloud' })).getByText('Sign in to see your saves')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(onPress).toHaveBeenCalled();
});

it('setup-from-wrong-file: says in the place of the line why a file was not taken, and opens another one', async () => {
  const onPress = vi.fn();
  const { rerender } = render(<SetupPlaces places={[place()]} />);
  expect(screen.getByText('Endstate looks in these places by itself')).toBeVisible();
  rerender(<SetupPlaces places={[place()]} refused={['“notes.txt” is not a save, so nothing was opened.']} again={{ onPress }} />);
  expect(screen.getByRole('alert')).toHaveTextContent(/^“notes\.txt” is not a save, so nothing was opened$/);
  expect(screen.queryByText('Endstate looks in these places by itself')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Open another file' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('says in the place of the line that a file was added, and covers nothing with it', () => {
  render(<SetupPlaces places={[place()]} added={['Endstate added “desk.endstate”. Use a save only from someone you trust.']} />);
  expect(screen.getByRole('status')).toHaveTextContent(/^Endstate added “desk\.endstate”\. Use a save only from someone you trust$/);
  expect(screen.getByRole('heading', { name: 'Set up from what?' })).toBeVisible();
  expect(screen.queryByText('Endstate looks in these places by itself')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Open another file' })).toBeNull();
});

it('opens what a save is from its own button, and hands over the button for the card to stand beside', async () => {
  const onAbout = vi.fn();
  const onOpen = vi.fn();
  render(<SetupPlaces places={[place({ saves: [{ key: 's', name: 'studio', detail: '12 apps', onOpen, onAbout }] })]} />);
  const button = screen.getByRole('button', { name: 'About studio' });
  await userEvent.click(button);
  expect(onAbout).toHaveBeenCalledWith(button);
  expect(onOpen).not.toHaveBeenCalled();
});

it('says that it still looks, and not that a place is empty', () => {
  render(<SetupPlaces places={[place({ looking: true })]} />);
  expect(screen.queryByText('Nothing here yet')).toBeNull();
  expect(screen.getByText('Looking')).toBeVisible();
});

it('says that this Endstate is too old for a save with a password, and leads to the update', async () => {
  const onPress = vi.fn();
  render(<SetupPlaces places={[place()]} tooOld={{ text: 'This save is locked, and this Endstate is too old to open it', act: { label: 'Update Endstate', onPress } }} />);
  expect(screen.getByRole('alert')).toHaveTextContent(/^This save is locked, and this Endstate is too old to open it/);
  await userEvent.click(screen.getByRole('button', { name: 'Update Endstate' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
