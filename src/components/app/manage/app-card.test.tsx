import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { whatIsKnown } from '@/lib/manage-known';
import { AppCard } from './app-card';

const APP = { source: 'winget', ref: 'Example.Notes', name: 'Example Notes' };
function open(change: 'gone' | 'same', waits: boolean) {
  const known = whatIsKnown({
    scan: {
      apps: [{ ...APP, version: '1.0', change, installed: change !== 'gone', manual: false }],
      changes: { savedAt: '2031-05-04T09:00:00Z', sameComputer: true },
      sources: [{ source: 'winget', status: 'succeeded' }],
      restartDue: waits ? [{ ...APP, unsure: false }] : [],
    },
    updates: { phase: 'answered', answer: { checkedAt: '2031-05-20T11:59:30Z', updates: [], notChecked: [], sources: [{ source: 'winget', status: 'succeeded' }], odd: false } },
    save: 'C:/saves/example.zip', at: '2031-05-20T11:59:00Z', linux: false, changedAt: null,
  });
  render(<AppCard row={known.rows[0]} known={known} now={new Date('2031-05-20T12:00:00Z')} anchor={() => null} onClose={vi.fn()} />);
  return screen.getByRole('dialog');
}

describe('the card of an app', () => {
  it.each(['gone', 'same'] as const)('says a restart that is due when the look finds the app %s', (change) => {
    expect(open(change, true)).toHaveTextContent('An update waits for a restart of the computer');
  });

  it('says nothing of updates for an app that is gone', () => {
    expect(open('gone', false)).not.toHaveTextContent('Updates');
  });
});
