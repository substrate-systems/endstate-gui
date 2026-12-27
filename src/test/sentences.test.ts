import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SAVE_PLACES, SAVE_SENTENCES } from './save-sentences';
import { PLACES, SENTENCES } from './setup-sentences';
import type { Words } from './sentences';

const DOC = 'docs/ux-language.md';
const cell = (text: string) => text.replace(/\|/g, '\\|');

describe.each<[string, readonly Words[], Record<string, string>]>([['save', SAVE_SENTENCES, SAVE_PLACES], ['setup', SENTENCES, PLACES]])('the sentences of %s', (screen, sentences, places) => {
  it('are the ones in the language document', () => {
    const part = new RegExp(`(<!-- ${screen}-sentences -->\\n)([^]*?)(<!-- /${screen}-sentences -->)`);
    const table = ['| Sentence | Where | True when |', '|----------|-------|-----------|', ...sentences.map(({ says, where, when }) => `| ${cell(says)} | ${places[where]} | ${cell(when)} |`)];
    const doc = readFileSync(DOC, 'utf8');
    if (process.env.WRITE_SENTENCES) return writeFileSync(DOC, doc.replace(part, (_all, start: string, _old: string, end: string) => `${start}\n${table.join('\n')}\n\n${end}`));
    expect(part.exec(doc)![2].trim().split('\n')).toEqual(table);
  });

  it('stand there once for a place', () => {
    const keys = sentences.map(({ says, where }) => `${where}: ${says}`);
    expect(keys.filter((key, at) => keys.indexOf(key) !== at)).toEqual([]);
  });
});
