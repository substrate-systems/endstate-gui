import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { inOrder, useKeptOrder } from './kept-order';

const rows = (...names: string[]) => names.map((name) => ({ name }));
const isPart = ({ name }: { name: string }) => name.startsWith('KB');

function look(first: { rows: Array<{ name: string }>; isRanked: boolean; open: boolean }) {
  const hook = renderHook((given: typeof first) => useKeptOrder(given.rows, given.isRanked, given.open, isPart), { initialProps: first });
  return { names: () => hook.result.current.map(({ name }) => name).join(' '), set: hook.rerender };
}

describe('the order of the apps while answers come', () => {
  it('is the one of names, then the updates go to the front once', () => {
    const { names, set } = look({ rows: rows('Notes', 'KB5000001', 'Atlas'), isRanked: false, open: true });
    expect(names()).toBe('Atlas Notes KB5000001');
    set({ rows: rows('Notes', 'KB5000001', 'Birch', 'Atlas'), isRanked: false, open: true });
    expect(names()).toBe('Atlas Birch Notes KB5000001');
    set({ rows: rows('Notes', 'Atlas', 'Birch', 'KB5000001'), isRanked: true, open: true });
    expect(names()).toBe('Notes Atlas Birch KB5000001');
    // The next package manager has an update of Birch, and finds an app that nobody knew.
    set({ rows: rows('Birch', 'Notes', 'Cedar', 'Atlas', 'KB5000001'), isRanked: true, open: true });
    expect(names()).toBe('Notes Atlas Birch KB5000001 Cedar');
  });

  it('stays while the screen looks again, also when it has no apps for a moment', () => {
    const { names, set } = look({ rows: rows('Notes', 'Atlas'), isRanked: true, open: true });
    set({ rows: [], isRanked: false, open: true });
    set({ rows: rows('Atlas', 'Notes'), isRanked: false, open: true });
    expect(names()).toBe('Notes Atlas');
    set({ rows: rows('Atlas', 'Notes'), isRanked: true, open: true });
    expect(names()).toBe('Notes Atlas');
  });

  it('begins anew when the person opens the screen again', () => {
    const { names, set } = look({ rows: rows('Notes', 'Atlas'), isRanked: true, open: true });
    const after = rows('Atlas', 'Notes');
    set({ rows: after, isRanked: true, open: false });
    expect(names()).toBe('Notes Atlas');
    set({ rows: after, isRanked: true, open: true });
    expect(names()).toBe('Atlas Notes');
  });

  it('keeps two apps with one name together', () => {
    expect(inOrder(rows('Paint', 'Atlas', 'Notes', 'Notes'), ['Notes', 'Notes', 'Atlas'])).toEqual(rows('Notes', 'Notes', 'Atlas', 'Paint'));
  });
});
