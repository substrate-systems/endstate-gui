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

it('says that a place is empty or not ready, and what to do there', async () => {
  const onPress = vi.fn();
  render(<SetupPlaces places={[place({ action: { label: 'Open another file', onPress: vi.fn() } }), place({ id: 'cloud', icon: Cloud, title: 'Endstate Cloud', note: 'Not signed in', empty: undefined, action: { label: 'Sign in', onPress } })]} />);
  expect(screen.getByText('Nothing here yet')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(onPress).toHaveBeenCalled();
});

it('says that it still looks, and not that a place is empty', () => {
  render(<SetupPlaces places={[place({ looking: true })]} />);
  expect(screen.queryByText('Nothing here yet')).toBeNull();
  expect(screen.getByText('Looking')).toBeVisible();
});
