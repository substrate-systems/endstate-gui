import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen } from '../../../test/test-utils';
import { Button } from '@/components/ui/button';
import { fitIcons } from './fit';
import type { BoardItem } from './item';
import { LeftForYou } from './left-for-you';
import { nextApp } from './move-between-apps';
import { StepHeading } from './parts';
import { lettersOf } from './face';
import { Column } from './room';
import { AppIcons, AppList, fitNamed } from './tray';

const item = (n: number): BoardItem => ({ key: `app-${n}`, name: `App ${n}`, spoken: `App ${n}, with settings`, look: 'plain' });
const items = [item(1), item(2), item(3)];

describe('the letters of an app without an icon', () => {
  it.each([['Amber Notes', 'AN'], ['notes', 'NO'], ['7-Zip', '7Z'], ['ソフト 管理', 'ソ管'], ['+++', '?'], ['', '?']])('makes %s into %s', (name, letters) => {
    expect(lettersOf(name)).toBe(letters);
  });
});

describe('the size of the icons', () => {
  it('shows every app of an ordinary computer at both window sizes', () => {
    expect(fitIcons(108, 892, 260, false).scrollHeight).toBeNull();
    expect(fitIcons(108, 716, 160, true).scrollHeight).toBeNull();
  });

  it('scrolls when the icons would get too small, and shows a part of the next row', () => {
    const { size, gap, scrollHeight } = fitIcons(420, 716, 160, true);
    expect(size).toBeGreaterThanOrEqual(22);
    expect((scrollHeight! / (size + gap)) % 1).toBeCloseTo(0.5, 1);
  });

  it('makes them small before it hides some, so that most of a full computer is in sight in little room', () => {
    const { size, gap, columns, scrollHeight } = fitIcons(232, 716, 110, true);
    expect(size).toBeLessThan(26);
    expect(columns * Math.floor((scrollHeight! + gap) / (size + gap))).toBeGreaterThan(232 / 4);
    // More room shows no fewer of them, but for the rounding of a row.
    const inSight = (height: number) => { const fit = fitIcons(232, 892, height, false); return fit.scrollHeight === null ? 232 : fit.columns * (fit.scrollHeight + fit.gap) / (fit.size + fit.gap); };
    for (let height = 90; height < 400; height += 10) expect(inSight(height + 30), String(height)).toBeGreaterThanOrEqual(inSight(height) * 0.9);
  });

  it('has a size for no app and for one', () => {
    expect(fitIcons(0, 700, 200, true).scrollHeight).toBeNull();
    expect(fitIcons(1, 700, 200, true).size).toBe(52);
  });
});

describe('the icons of few apps, with their names', () => {
  const room = { largest: 72, usual: 3, most: 6, text: 79 };
  const heightOf = (count: number, { size, columns }: { size: number; columns: number }) => { const rows = Math.ceil(count / columns); return rows * (size + room.text) + (rows - 1) * 20; };

  it('have their usual size and two rows where there is room', () => {
    expect(fitNamed(6, 400, room)).toEqual({ size: 72, columns: 3 });
    expect(fitNamed(6, Infinity, room)).toEqual({ size: 72, columns: 3 });
  });

  it('give way: one row before they get smaller, and never higher than the room', () => {
    expect(fitNamed(6, 200, room)).toEqual({ size: 72, columns: 6 });
    for (let count = 1; count <= 16; count += 1) for (let height = 60; height < 500; height += 10) {
      const fit = fitNamed(count, height, room);
      if (fit) expect(heightOf(count, fit), `${count} in ${height}`).toBeLessThanOrEqual(height);
    }
  });

  it('go without names where the names have no room', () => {
    expect(fitNamed(6, 100, room)).toBeNull();
  });
});

describe('the arrow keys', () => {
  // Three in the first row, two below them.
  const spots = [[0, 0], [50, 0], [100, 0], [25, 50], [75, 50]].map(([left, top]) => ({ left, top }));
  it.each([['ArrowRight', 0, 1], ['ArrowRight', 4, 4], ['ArrowLeft', 0, 0], ['ArrowDown', 2, 4], ['ArrowDown', 3, 3], ['ArrowUp', 4, 1], ['End', 0, 4], ['Home', 4, 0], ['a', 0, null]] as const)('%s from %i leads to %s', (key, from, to) => {
    expect(nextApp(spots, from, key)).toBe(to);
  });

  it('makes the tray one stop of the Tab key, which stays where the person was', () => {
    renderWithProviders(<AppIcons items={items} shown={null} openKey={null} onOpen={() => {}} />);
    const tiles = items.map(({ spoken }) => screen.getByRole('button', { name: spoken }));
    expect(tiles.map((tile) => tile.tabIndex)).toEqual([0, -1, -1]);
    tiles[0].focus();
    fireEvent.keyDown(tiles[0], { key: 'ArrowRight' });
    expect(tiles[1]).toHaveFocus();
    expect(tiles.map((tile) => tile.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('puts the Tab stop on an app that the filter lets through', () => {
    renderWithProviders(<AppIcons items={items} shown={new Set(['app-3'])} openKey={null} onOpen={() => {}} />);
    expect(screen.getByRole('button', { name: 'App 3, with settings' }).tabIndex).toBe(0);
    expect(screen.getByRole('button', { name: 'App 1, with settings' })).toBeDisabled();
  });
});

it('gives the list a tick only to an app that has one', () => {
  const onTick = vi.fn();
  const groups = [{ id: 'apps', title: 'Apps, 2', items: [{ ...items[0], tick: { on: true, label: 'Save App 1' } }, items[1]] }];
  renderWithProviders(<AppList groups={groups} openKey={null} onOpen={() => {}} onTick={onTick} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Save App 1' }));
  expect(onTick).toHaveBeenCalledWith('app-1');
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
});

it('gives the heading the focus after a step change took it from the button, and leaves it alone otherwise', () => {
  const { rerender } = renderWithProviders(<><StepHeading step="a">First</StepHeading><Button>Stay</Button></>);
  expect(screen.getByRole('heading')).toHaveFocus();
  screen.getByRole('button').focus();
  rerender(<><StepHeading step="b">Second</StepHeading><Button>Stay</Button></>);
  expect(screen.getByRole('button')).toHaveFocus();
});

it('gives the heading the focus when a press takes its own button away', () => {
  const page = (press: boolean) => <Column><StepHeading step="a">Page</StepHeading>{press && <Button>Leave these out</Button>}<Button>Other</Button></Column>;
  const { rerender } = renderWithProviders(page(true));
  screen.getByRole('button', { name: 'Leave these out' }).focus();
  rerender(page(false));
  expect(screen.getByRole('heading')).toHaveFocus();
  screen.getByRole('button', { name: 'Other' }).focus();
  rerender(page(false));
  expect(screen.getByRole('button', { name: 'Other' })).toHaveFocus();
});

describe('a page opens with its heading in sight', () => {
  const scrolled = vi.fn();
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300);
    HTMLElement.prototype.scrollIntoView = function () { scrolled(this.textContent); };
  });
  afterEach(() => { vi.restoreAllMocks(); scrolled.mockClear(); delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView; });
  const page = (opens?: string, more?: ReactNode) => <Column data-testid="page" opens={opens}><StepHeading step="a">Page</StepHeading>{more}</Column>;

  it('goes to the answer of a press once, and to nothing else', () => {
    const left = <LeftForYou things={[{ key: 'a', name: 'Notes', says: 'Could not be installed', picture: null }]} />;
    const { rerender } = renderWithProviders(page(undefined, left));
    expect(screen.getByText('Could not be installed')).toBeVisible();
    expect(scrolled).not.toHaveBeenCalled();
    rerender(page(undefined, <p data-answer>Everything is here</p>));
    rerender(page(undefined, <p data-answer>Everything is here</p>));
    expect(scrolled.mock.calls).toEqual([['Everything is here']]);
  });

  it('begins at the heading when another page opens in the same frame', () => {
    const { rerender } = renderWithProviders(page('run'));
    screen.getByTestId('page').scrollTop = 90;
    rerender(page('run'));
    expect(screen.getByTestId('page').scrollTop).toBe(90);
    rerender(page('results'));
    expect(screen.getByTestId('page').scrollTop).toBe(0);
  });
});

it('gives a control its focus back after it was off while Endstate worked', () => {
  const page = (busy: boolean) => <Column><StepHeading step="a">Page</StepHeading><Button disabled={busy}>Bring the settings</Button><Button>Other</Button></Column>;
  const { rerender } = renderWithProviders(page(false));
  const button = screen.getByRole('button', { name: 'Bring the settings' });
  button.focus();
  rerender(page(true));
  // A browser takes the focus from a control that is off.
  button.blur();
  rerender(page(false));
  expect(button).toHaveFocus();
  // The person who went on, or who left it by themselves, is not brought back.
  rerender(page(true));
  screen.getByRole('button', { name: 'Other' }).focus();
  rerender(page(false));
  expect(screen.getByRole('button', { name: 'Other' })).toHaveFocus();
  screen.getByRole('button', { name: 'Other' }).blur();
  rerender(page(false));
  expect(document.body).toHaveFocus();
});

describe('the heading of a new step', () => {
  /** The words before it that fade, when the browser measured the lines with this width. */
  const fading = async (width: number) => {
    const goes = vi.fn(() => ({}));
    Element.prototype.animate = goes as never;
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width } as DOMRect);
    try {
      const { rerender, container } = renderWithProviders(<StepHeading step="one">First words</StepHeading>);
      await new Promise((drawn) => { requestAnimationFrame(() => requestAnimationFrame(drawn)); });
      rerender(<StepHeading step="two">Other words</StepHeading>);
      return [...container.querySelectorAll<HTMLElement>('[data-was]')].map((line) => line.dataset.was);
    } finally {
      box.mockRestore();
      vi.unstubAllGlobals();
      delete (Element.prototype as { animate?: unknown }).animate;
    }
  };

  it('fades the old words, but not a line without a width, which would be a column of letters', async () => {
    expect(await fading(300)).toEqual(['First words']);
    expect(await fading(0)).toEqual([]);
  });
});
