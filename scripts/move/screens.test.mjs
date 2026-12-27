import assert from 'node:assert/strict';
import test from 'node:test';

import { press } from './screens.mjs';

// A driver that answers each search and each click with the next of these: an error, or nothing when it works.
function sessionOf({ searches = [], clicks = [] }) {
  const done = { searches: 0, clicks: 0 };
  const next = (kind, errors) => {
    const message = errors[done[kind]++];
    if (message) throw new Error(message);
  };
  return { done, findBy: async () => { next('searches', searches); return 'the button'; }, click: async () => next('clicks', clicks) };
}

test('a press outlives a driver error of the search and a covered button, and never repeats another failed click', async () => {
  const moved = sessionOf({ searches: ['WebDriver POST /execute/sync failed: javascript error aborted by navigation'] });
  await press(moved, 'Go');
  assert.deepEqual(moved.done, { searches: 2, clicks: 1 });

  const covered = sessionOf({ clicks: ['WebDriver POST /click failed: element click intercepted'] });
  await press(covered, 'Go');
  assert.deepEqual(covered.done, { searches: 2, clicks: 2 });

  // Nobody knows whether this click arrived, and a second one could answer the next question.
  const lost = sessionOf({ clicks: ['WebDriver POST /click failed: timeout'] });
  await assert.rejects(press(lost, 'Go'), /timeout/);
  assert.equal(lost.done.clicks, 1);
});
