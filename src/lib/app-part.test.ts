import { expect, it } from 'vitest';
import { isPart, partsLast } from './app-part';

it.each([
  ['KB1234567', true], ['kb1234567', true], ['KB12', false], ['KB1234567 Viewer', false], ['Example.KB1234567', false], ['Notes', false],
])('knows a Windows update by its number alone: %s', (name, is) => {
  expect(isPart(name)).toBe(is);
  expect(isPart('Notes', null, undefined, name)).toBe(is);
});

it('puts the parts last and keeps the order of the others', () => {
  expect(partsLast(['b', 'KB1234567', 'a'], (name) => isPart(name))).toEqual(['b', 'a', 'KB1234567']);
});
