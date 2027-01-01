import { expect, it } from 'vitest';
import { renderWithProviders, screen } from '../../../test/test-utils';
import { UndoPage } from './setup-undo';

it('undo: keeps every icon of a large setup inside the narrower tray', () => {
  const apps = Array.from({ length: 71 }, (_, index) => ({ key: `app-${index}`, name: `App ${index}` }));
  renderWithProviders(<UndoPage step="undo" heading="Undo this setup?" apps={apps} />);
  const icons = screen.getAllByRole('button');
  expect(icons).toHaveLength(71);
  const { width } = icons[0].parentElement!.style;
  expect(parseFloat(width)).toBeGreaterThan(0);
  expect(parseFloat(width)).toBeLessThanOrEqual(700);
});

it('undone: every app that left is a faint mark in its place, and the one that stayed is not', () => {
  const apps = [{ key: 'a', name: 'Cedar Notes' }, { key: 'b', name: 'Maple Chat', stays: true }];
  renderWithProviders(<UndoPage step="undo" heading="Partly undone" apps={apps} areGone />);
  expect(screen.getByRole('button', { name: 'Cedar Notes, removed' })).toHaveAttribute('data-look', 'gone');
  expect(screen.getByRole('button', { name: 'Maple Chat, still here' })).toHaveAttribute('data-look', 'bad');
});
