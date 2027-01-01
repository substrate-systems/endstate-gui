/** Which text holds a recovery key. `cmd.rs` keeps the file of a key by the same rule, and has the same cases. */
import { describe, expect, it } from 'vitest';
import { KEY_WORDS } from '@/test/recovery-key';
import { keyText, readKeyFile } from './key-file';

const key = KEY_WORDS.join(' ');
const changed = (word: string) => [word, ...KEY_WORDS.slice(1)].join(' ');

describe('a file with a recovery key', () => {
  it.each([
    ['a line of the person below it', `# A remark\n\n${key}\nthis is my key, keep it\n`],
    ['a line of the person above it', `my key\r\n${key}\r\n`],
    ['one word on each line', `# A remark\n${KEY_WORDS.join('\n')}\n`],
  ])('is read with %s', (_, text) => expect(readKeyFile(text)?.words).toEqual(KEY_WORDS));

  it.each([
    ['two lines that could be the key', `${key}\n${key}\n`],
    ['a line beside a key that is on many lines', `my key\n${KEY_WORDS.join('\n')}\n`],
    ['the key in a remark alone', `# ${key}\n`],
    ['one word too many on the line', `${key} word\n`],
    ['a number in a word', changed('w0rd')],
    ['a large letter', changed('Word')],
    ['a word that is too short', changed('to')],
    ['a word that is too long', changed('wordwordw')],
  ])('is none with %s', (_, text) => expect(readKeyFile(text)).toBeNull());

  it('says in the copy what a person who has it can do, and the copy is still a key', () => {
    const text = keyText(KEY_WORDS, { email: 'user@example.com', madeOn: '2026-03-09' });
    expect(text.split('\n')).toContain('# Anyone with this phrase can reset your passphrase and decrypt your data.');
    expect(readKeyFile(text)?.words).toEqual(KEY_WORDS);
  });
});
