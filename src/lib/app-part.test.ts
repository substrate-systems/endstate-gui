import { expect, it } from 'vitest';
import { isPart, partsLast } from './app-part';

it.each([
  ['KB1234567', true], ['kb1234567', true], ['KB12', false], ['KB1234567 Viewer', false], ['Example.KB1234567', false], ['Notes', false],
])('knows a Windows update by its number alone: %s', (name, is) => {
  expect(isPart(undefined, name)).toBe(is);
  expect(isPart(undefined, 'Notes', null, undefined, name)).toBe(is);
});

it('puts the parts last and keeps the order of the others', () => {
  expect(partsLast(['b', 'KB1234567', 'a'], (name) => isPart(undefined, name))).toEqual(['b', 'a', 'KB1234567']);
});

it('takes the word of the engine for a tool, and for nothing else', () => {
  expect(isPart('tool', 'Example Graphics Driver')).toBe(true);
  expect(isPart('app', 'Example Notes')).toBe(false);
});
