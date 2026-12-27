import { describe, it, expect } from 'vitest';
import { AnswerShapeError } from '../lib/answer-shape';
import { parseScan, parseUpdates } from '../lib/manage-answer';
import { MANAGE_SCENES, manageAnswers } from './mock-manage';

/**
 * The browser tests see only the fake engine, so its answers must pass the parser that reads the real ones.
 * The parser forgives an odd row, and this test does not.
 */
describe('the fake engine speaks the contract of scan and updates', () => {
  const scenes = MANAGE_SCENES.filter((scene) => scene !== 'other_shape').flatMap((scene) => [[scene, true], [scene, false]] as const);

  it.each(scenes)('%s, compared with a save: %s', (scene, compared) => {
    // Through text, as the real answer comes.
    const answers = JSON.parse(JSON.stringify(manageAnswers(scene, compared)));
    const scan = parseScan(answers.scan);
    const updates = parseUpdates(answers.updates);
    expect(scan.changes !== undefined).toBe(compared);
    if (scene !== 'odd_rows') {
      for (const row of answers.scan.apps) {
        expect(row).toMatchObject({ source: expect.stringMatching(/./), ref: expect.stringMatching(/./), name: expect.stringMatching(/./), installed: expect.any(Boolean) });
        if (compared) expect(row.change).toMatch(/^(gone|new|moved|same|left_out|not_checked)$/);
        else expect(row).not.toHaveProperty('change');
        if (row.change === 'not_checked') expect(row.reason).toMatch(/./);
      }
      if (compared) expect(Object.values<number>(answers.scan.changes.counts).reduce((sum, count) => sum + count, 0)).toBe(answers.scan.apps.length);
    }
    expect(updates.odd).toBe(false);
    // The engine gives Endstate itself no row, in neither answer.
    expect([...scan.apps, ...updates.updates].map((row) => row.ref.toLowerCase()).filter((ref) => ref.includes('endstate'))).toEqual([]);
    // Each update belongs to an app of the scan, and none to an app that a person updates by hand.
    for (const update of updates.updates) {
      const app = scan.apps.find((row) => row.source === update.source && row.ref === update.ref);
      expect(app?.manual).toBe(false);
    }
  });

  it('has one scene outside the contract, which the parser refuses', () => {
    expect(() => parseScan(manageAnswers('other_shape', true).scan)).toThrow(AnswerShapeError);
  });
});
