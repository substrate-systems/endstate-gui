import { describe, expect, it } from 'vitest';
import { pngOnly, withoutIcons } from './png-icon';

const PNG = 'data:image/png;base64,iVBORw0KGgo+/w==';

it('lets a PNG data address through', () => {
  expect(pngOnly('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
});

it.each([
  'https://example.com/icon.png', 'data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', 'data:image/png;base64,AA"onerror=',
  'data:image/png;base64,', ' data:image/png;base64,AAAA', 'data:image/png;base64,AAAA\n', '', null, undefined, 7,
])('refuses %j', (value) => {
  expect(pngOnly(value)).toBeUndefined();
});

it('says the same about an icon each time', () => {
  for (let i = 0; i < 3; i++) {
    expect(pngOnly(`${PNG.slice(0, -2)}==`)).toBe(PNG);
    expect(pngOnly(`${PNG} `)).toBeUndefined();
  }
});

describe('withoutIcons', () => {
  it('leaves no icon in a text, and everything else as it is', () => {
    const answer = { data: { appsIncluded: [{ id: 'a', icon: PNG, name: 'data:image/png is a word' }, { id: 'b' }, { id: 'c', icon: 'data:image/svg+xml;base64,PHN2Zz4=' }] } };
    const text = withoutIcons(`before ${JSON.stringify(answer)} after`);
    expect(text).not.toContain('base64');
    expect(JSON.parse(text.slice('before '.length, -' after'.length))).toEqual({
      data: { appsIncluded: [{ id: 'a', icon: '(icon)', name: 'data:image/png is a word' }, { id: 'b' }, { id: 'c', icon: '(icon)' }] },
    });
  });

  it('finds icons in an answer that is itself in a text, and in one that was cut', () => {
    expect(withoutIcons(JSON.stringify({ raw: JSON.stringify({ icon: PNG }) }))).toBe('{"raw":"{\\"icon\\":\\"(icon)\\"}"}');
    expect(withoutIcons('{"icon":"data:image/png;base64,iVBORw0KGg')).toBe('{"icon":"(icon)');
  });

  it('takes no longer than a moment for a large answer', () => {
    const large = JSON.stringify(Array.from({ length: 400 }, () => ({ icon: `data:image/png;base64,${'A'.repeat(28_000)}` })));
    const start = performance.now();
    expect(withoutIcons(large).length).toBeLessThan(400 * 40);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
