import { describe, expect, it } from 'vitest';
import { oneLine, plainName, quotedName } from './setup-text';

describe('oneLine', () => {
  it('puts a text on one line without control or direction characters', () => {
    expect(oneLine(' Photo\n\n\teditor\u2028pro\u0007 ')).toBe('Photo editor pro');
    expect(oneLine('\u202EPhoto\u2066 \u200Beditor\u200F\u061C\uFEFF')).toBe('Photo editor');
  });

  it('keeps the joiners that a name needs in its own script', () => {
    expect(oneLine('\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645')).toBe('\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645');
    expect(oneLine('Crew \u{1F469}\u200D\u{1F680}')).toBe('Crew \u{1F469}\u200D\u{1F680}');
  });
});

describe('a text that the engine did not send', () => {
  it('is empty and does not stop the screen', () => {
    expect(oneLine(undefined)).toBe('');
    expect(oneLine(null)).toBe('');
  });
});

describe('plainName', () => {
  it('keeps an ordinary name as it is', () => {
    expect(plainName('Notepad++ (64-bit x64)')).toBe('Notepad++ (64-bit x64)');
  });

  it('shortens a long name and never cuts a character in two', () => {
    expect(plainName('a'.repeat(80))).toBe('a'.repeat(80));
    expect(plainName('a'.repeat(81))).toBe(`${'a'.repeat(79)}…`);
    expect(plainName('\u{1F680}'.repeat(200))).toBe(`${'\u{1F680}'.repeat(79)}…`);
  });

  it('takes the first text that shows something', () => {
    expect(plainName(undefined, '\u200B\n', 'photo-editor')).toBe('photo-editor');
    expect(plainName(undefined, null, '')).toBe('');
  });
});

describe('quotedName', () => {
  it('marks where a name starts and ends', () => {
    expect(quotedName('Photo\neditor')).toBe('“Photo editor”');
    expect(quotedName('Photo” editor "pro“')).toBe("“Photo' editor 'pro'”");
  });

  it('quotes nothing when there is no name', () => {
    expect(quotedName(undefined, '\u200B')).toBe('');
  });
});
