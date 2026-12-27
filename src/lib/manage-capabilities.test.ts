import { describe, it, expect } from 'vitest';
import { engineHasCommand, engineTakes } from './manage-capabilities';

describe('engineHasCommand', () => {
  it.each<[unknown, boolean]>([
    [null, false],
    [{}, false],
    [{ commands: ['scan'] }, false],
    [{ commands: { capture: { supported: true } } }, false],
    [{ commands: { scan: { supported: false } } }, false],
    [{ commands: { scan: { supported: true, flags: [] } } }, true],
    [{ commands: { scan: { flags: ['--json'] } } }, true],
  ])('%j: %s', (caps, expected) => {
    expect(engineHasCommand(caps as never, 'scan')).toBe(expected);
  });
});

it.each<[unknown, boolean]>([
  [null, false],
  [{ commands: { capture: { supported: true } } }, false],
  [{ commands: { capture: { supported: true, flags: '--keep' } } }, false],
  [{ commands: { capture: { supported: false, flags: ['--keep'] } } }, false],
  [{ commands: { schedule: { supported: true, flags: ['--from'] } } }, false],
  [{ commands: { saves: { supported: true, flags: ['--to', '--from'] } } }, true],
])('engineTakes %j: %s', (caps, expected) => {
  expect(engineTakes(caps as never, 'saves', '--from')).toBe(expected);
});
