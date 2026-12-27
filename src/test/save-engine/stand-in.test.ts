import { expect, it } from 'vitest';
import { RECORDED } from './recorded';
import { gistOf, Refusal, standIn } from './stand-in';

it('gives the answers of the real engine for the same requests', () => {
  expect(RECORDED.length).toBeGreaterThan(90);
  for (const { computer, exclude, answer, error } of RECORDED) {
    let mine: unknown;
    try { mine = gistOf(standIn(computer, exclude)); } catch (failure) {
      if (!(failure instanceof Refusal)) throw failure;
      mine = failure.code;
    }
    expect(mine, JSON.stringify({ computer, exclude })).toEqual(error ?? gistOf(answer!));
  }
});
