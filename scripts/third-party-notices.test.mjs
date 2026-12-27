import assert from 'node:assert/strict';
import test from 'node:test';

import { licenceChoices, renderNotices, selectLicence } from './third-party-notices.mjs';

const MIT = 'Copyright (c) Example\n\nPermission is hereby granted, free of charge, to any person';
const APACHE = 'Apache License\nVersion 2.0';
const ids = expression => licenceChoices(expression).map(choices => choices.map(choice => choice.id));

test('reads the licence expressions that packages use, and stops at one it does not know', () => {
  assert.deepEqual(ids('MIT/Apache-2.0'), [['MIT', 'Apache-2.0']]);
  assert.deepEqual(ids('Unlicense OR MIT'), [['MIT']]);
  assert.deepEqual(ids('(MIT AND Zlib)'), [['MIT'], ['Zlib']]);
  assert.deepEqual(ids('(MIT OR Apache-2.0) AND Unicode-3.0'), [['MIT', 'Apache-2.0'], ['Unicode-3.0']]);
  for (const expression of ['GPL-3.0-only', 'MIT AND GPL-3.0-only', 'MIT OR ISC AND Zlib', '', null]) {
    assert.throws(() => licenceChoices(expression), /licence/);
  }
});

test('takes the text of the chosen licence and never a licence without its text', () => {
  const files = [
    { name: 'COPYRIGHT', text: 'Copyright Example' },
    { name: 'LICENSE-APACHE', text: APACHE },
    { name: 'LICENSE-MIT', text: MIT },
  ];
  assert.deepEqual(selectLicence('Apache-2.0 OR MIT', files), { licence: 'MIT', texts: ['Copyright Example', MIT] });
  assert.deepEqual(selectLicence('Apache-2.0 AND MIT', files).texts, ['Copyright Example', APACHE, MIT]);
  assert.equal(selectLicence('MIT OR Apache-2.0', [{ name: 'LICENSE', text: APACHE }]).licence, 'Apache-2.0');
  assert.throws(() => selectLicence('MIT', [{ name: 'LICENSE', text: APACHE }]), /no file holds the text/);
});

test('names packages with one text together, whatever their order, and points to MPL sources', () => {
  const entries = [
    { name: 'b (npm)', licence: 'MIT', texts: [MIT] },
    { name: 'a (Rust)', licence: 'MIT', texts: [MIT.replaceAll('\n', '\n ')] },
    { name: 'c (Rust)', licence: 'MPL-2.0', texts: ['Mozilla Public License'], source: 'c 1.2.3: https://example.org/c' },
  ];
  const notices = renderNotices(entries);
  assert.match(notices, /=\na \(Rust\)\nb \(npm\)\nLicence: MIT\n/);
  assert.match(notices, /\nc \(Rust\)\nLicence: MPL-2\.0\nSource code, used without changes:\n {2}c 1\.2\.3: https:\/\/example\.org\/c\n/);
  assert.equal(renderNotices([entries[2], entries[0], { ...entries[1], texts: [MIT] }]), notices);
});
