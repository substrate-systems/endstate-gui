import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { inOrder, useKeptOrder } from './kept-order';

const rows = (...names: string[]) => names.map((name) => ({ name }));
const isPart = ({ name }: { name: string }) => name.startsWith('KB');

function look(first: { rows: Array<{ name: string }>; isSettled: boolean; open: boolean }) {
  const hook = renderHook((given: typeof first) => useKeptOrder(given.rows, given.isSettled, given.open, isPart), { initialProps: first });
  return { names: () => hook.result.current.map(({ name }) => name).join(' '), set: hook.rerender };
}

describe('the order of the apps while answers come', () => {
  it('is the one of names, also when the updates come', () => {
    const { names, set } = look({ rows: rows('Notes', 'KB5000001', 'Atlas'), isSettled: false, open: true });
    expect(names()).toBe('Atlas Notes KB5000001');
    set({ rows: rows('Notes', 'KB5000001', 'Birch', 'Atlas'), isSettled: false, open: true });
    expect(names()).toBe('Atlas Birch Notes KB5000001');
    // The answer comes in the order of the updates, and no app moves.
    set({ rows: rows('Notes', 'Atlas', 'Birch', 'KB5000001'), isSettled: true, open: true });
    expect(names()).toBe('Atlas Birch Notes KB5000001');
    // The next package manager finds an app that nobody knew.
    set({ rows: rows('Birch', 'Notes', 'Aspen', 'Atlas', 'KB5000001'), isSettled: true, open: true });
    expect(names()).toBe('Atlas Birch Notes KB5000001 Aspen');
  });

  it('stays while the screen looks again, also when it has no apps for a moment', () => {
    const { names, set } = look({ rows: rows('Notes', 'Birch'), isSettled: true, open: true });
    set({ rows: rows('Notes', 'Birch', 'Atlas'), isSettled: true, open: true });
    set({ rows: [], isSettled: false, open: true });
    set({ rows: rows('Atlas', 'Birch', 'Notes'), isSettled: false, open: true });
    expect(names()).toBe('Birch Notes Atlas');
    set({ rows: rows('Atlas', 'Birch', 'Notes'), isSettled: true, open: true });
    expect(names()).toBe('Birch Notes Atlas');
  });

  it('begins anew when the person opens the screen again', () => {
    const { names, set } = look({ rows: rows('Notes', 'Birch'), isSettled: true, open: true });
    const after = rows('Notes', 'Birch', 'Atlas');
    set({ rows: after, isSettled: true, open: false });
    expect(names()).toBe('Birch Notes Atlas');
    set({ rows: after, isSettled: true, open: true });
    expect(names()).toBe('Atlas Birch Notes');
  });

  it('keeps two apps with one name together', () => {
    expect(inOrder(rows('Paint', 'Atlas', 'Notes', 'Notes'), ['Notes', 'Notes', 'Atlas'])).toEqual(rows('Notes', 'Notes', 'Atlas', 'Paint'));
  });
});
