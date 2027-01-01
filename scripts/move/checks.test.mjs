import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  againProblems, askedAgainProblems, Checks, failedProblems, fileProblems, foundProblems, groupProblems, headingProblems, installedTwice, installProblems, labelProblems, menuCommand,
  menuProblems, oneTimeProblems, openedBy, questionProblems, readPlan, receiptProblems, resultProblems, sameProblems, settingProblems, startProblems, undoProblems, whatChanged, wordProblems,
} from './checks.mjs';

const row = (name, group, says = '', spoken = '') => ({ key: name, name, group, says, spoken });
const programs = [
  { winget: 'Example.Reader', name: '^Reader$', before: 'Ready to install', after: 'Installed', installs: { flatpak: 'org.example.Reader' } },
  { winget: 'Example.Writer', name: '^(Writer|Cog$)', before: 'Need a replacement', choose: '^Cog$', acceptLicence: true, optionSays: ['password'], says: ['password'], after: 'Get these yourself' },
];
const settings = [{ name: '^Reader$', linux: '~/.reader', saved: 'new', earlier: 'old', says: '1 file' }, { name: '^Writer$', says: 'no place' }];
const screen = {
  groups: [{ title: 'Ready to install', rows: [row('Reader')] }, { title: 'Need a replacement', rows: [row('Writer', '', 'It needs a password')] }],
  counts: [1, 1], programs, at: 'before',
};
const oneTime = {
  question: { says: 'Nix Set up once, with your password. 1 app comes from it', ways: ['Leave that app out', 'Set it up'] },
  agreed: 'Your password, once At the start. 1 of these apps needs it', rows: [row('Reader', 'Need the one-time setup'), row('Writer', 'Ready to install')],
};
const asked = [{ name: 'Writer', licence: false, marked: [], says: 'It needs a password' }, { name: 'Writer', licence: true, marked: [], says: '' }];
const listed = [{ name: 'Reader', ticked: true, says: '1 file' }, { name: 'Writer', ticked: null, says: 'It has no place here' }];
const nothing = { flatpaks: [], commands: [], menu: [], files: {} };
const fresh = { ...nothing, files: { '~/.reader': 'old' } };
const after = { ...nothing, flatpaks: ['org.example.Reader'], files: { '~/.reader': 'new' } };
const title = { heading: '1 app is ready to use', line: '1 other is left for you. 2 apps did not come' };
const receipt = ['Not in this file'];
const without = (field) => programs.map((program) => ({ ...program, [field]: undefined }));
const started = { name: 'cog', asked: true, ended: true, code: null, signal: 'SIGTERM' };

// Each check with something right to look at, and then with nothing: an empty screen, an empty list, a plan without the
// field, a program that did not start. Nothing to look at is never right.
const CHECKS = {
  groups: [() => groupProblems(screen), {
    'an empty screen': () => groupProblems({ groups: [], counts: [], programs, at: 'before' }),
    'an empty screen without a plan': () => groupProblems({ groups: [], counts: [] }),
    'no group in the plan': () => groupProblems({ ...screen, programs: without('before') }),
  }],
  words: [() => wordProblems([row('Writer', '', 'It needs a Password')], programs, 'says'), {
    'an empty screen': () => wordProblems([], programs, 'says'),
    'no words in the plan': () => wordProblems([row('Writer')], without('says'), 'says'),
    'an empty list of words': () => wordProblems([row('Writer')], [{ ...programs[1], says: [] }], 'says'),
    'an empty plan': () => wordProblems([row('Writer')], [], 'says'),
  }],
  'the one-time setup': [() => oneTimeProblems(oneTime), {
    'an empty screen': () => oneTimeProblems({ ...oneTime, rows: [] }),
    'no question': () => oneTimeProblems({ ...oneTime, question: null }),
    'a question without words': () => oneTimeProblems({ ...oneTime, question: { ...oneTime.question, says: '' } }),
    'no way to leave it': () => oneTimeProblems({ ...oneTime, question: { ...oneTime.question, ways: ['Set it up'] } }),
    'no word after the yes': () => oneTimeProblems({ ...oneTime, agreed: undefined }),
  }],
  'one yes for all': [() => askedAgainProblems(null, [row('Reader', 'Ready to install')]), {
    'an empty screen': () => askedAgainProblems(null, []),
    'a second question': () => askedAgainProblems(oneTime.question, [row('Reader', 'Ready to install')]),
    'a program that still waits': () => askedAgainProblems(null, oneTime.rows),
  }],
  questions: [() => questionProblems(asked, programs), {
    'no question': () => questionProblems([], programs),
    'no question without a plan': () => questionProblems([]),
    'no question about the licence': () => questionProblems(asked.slice(0, 1), programs),
    'no answer in the plan': () => questionProblems(asked, [programs[0]]),
    'an option without words': () => questionProblems([{ ...asked[0], says: '' }, asked[1]], programs),
  }],
  settings: [() => settingProblems(listed, settings), {
    'an empty list': () => settingProblems([], settings),
    'an empty list without a plan': () => settingProblems([]),
    'no row for one': () => settingProblems(listed.slice(0, 1), settings),
    'a row without words': () => settingProblems([listed[0], { ...listed[1], says: '' }], settings),
  }],
  heading: [() => headingProblems('Save 2 apps', /^Save 2/), {
    'no heading': () => headingProblems('', /^Save 2/),
    'no page': () => headingProblems(undefined, /^Save 2/),
  }],
  'the title of the result': [() => resultProblems(title, programs), {
    'no heading': () => resultProblems({ ...title, heading: '' }, programs),
    'no heading without a plan': () => resultProblems({ ...title, heading: undefined }),
    'no line below it': () => resultProblems({ ...title, line: '' }, programs),
    'no line without a plan': () => resultProblems({ ...title, line: undefined }),
    'a plan that brings nothing': () => resultProblems({ ...title, heading: '0 apps are ready to use' }, without('after')),
  }],
  button: [() => labelProblems('Install 1 app', programs), {
    'no button': () => labelProblems(undefined, programs),
    'a plan that brings nothing': () => labelProblems('Install 0 apps', without('installs')),
  }],
  'failed installs': [() => failedProblems([row('Reader', 'Installed')]), {
    'an empty screen': () => failedProblems([]),
    'nothing installed': () => failedProblems([row('Writer', 'Did not come')]),
  }],
  'the second look': [() => againProblems([row('Reader', 'Installed')], [row('Reader', 'Need a replacement', '', 'Reader, already here')]), {
    'an empty first run': () => againProblems([], [row('Reader', 'Already here', '', 'Reader, already here')]),
    'an empty second screen': () => againProblems([row('Reader', 'Installed')], []),
    'a program that is not here': () => againProblems([row('Reader', 'Installed')], [row('Reader', 'Ready to install', '', 'Reader, ready')]),
  }],
  'the second result': [() => installedTwice([row('Reader', 'Already here')]), { 'an empty screen': () => installedTwice([]) }],
  installs: [() => installProblems(fresh, after, programs), {
    'nothing on the disk': () => installProblems(nothing, nothing, programs),
    'nothing on the disk without a plan': () => installProblems(nothing, nothing),
    'a plan that installs nothing': () => installProblems(fresh, after, without('installs')),
  }],
  files: [() => fileProblems(after.files, settings, 'saved'), {
    'no file': () => fileProblems({}, settings, 'saved'),
    'no settings in the plan': () => fileProblems(after.files, [], 'saved'),
    'no bytes in the plan': () => fileProblems({}, [{ ...settings[0], saved: undefined }], 'saved'),
  }],
  'the same disk': [() => sameProblems({ fresh, after, before: fresh, now: fresh, when: 'later' }), {
    'a setup that brought nothing': () => sameProblems({ fresh, after: fresh, before: fresh, now: fresh, when: 'later' }),
  }],
  undo: [() => undoProblems(['Back to how it was', 'The apps are back to how they were']), {
    'no undo': () => undoProblems([]),
    'an undo without an end': () => undoProblems([undefined]),
    'an undo of a part': () => undoProblems(['Partly undone']),
  }],
  start: [() => startProblems(started), {
    'a program that did not start': () => startProblems({ name: 'cog', asked: false, code: null, signal: 'spawn sh ENOENT' }),
    'a command that is not there': () => startProblems({ name: 'cog', asked: false, code: 127, signal: null }),
    'no answer at all': () => startProblems({ name: 'cog' }),
  }],
  menu: [() => menuProblems(['org.example.Reader'], [{ id: 'org.example.Reader', command: 'reader' }]), {
    'an empty menu': () => menuProblems(['org.example.Reader'], []),
    'an empty menu and no Flatpak': () => menuProblems([], []),
    'an entry that a person cannot start': () => menuProblems(['org.example.Reader'], [{ id: 'org.example.Reader', command: null }]),
    'an entry of another program only': () => menuProblems(['org.example.Reader'], [{ id: 'cog', command: 'cog' }]),
  }],
  'found on Windows': [() => foundProblems(programs, [['Save Reader'], ['Save Writer']]), {
    'an empty screen': () => foundProblems(programs, [[], []]),
    'no answer': () => foundProblems(programs, []),
    'an empty plan': () => foundProblems([], []),
  }],
  receipt: [() => receiptProblems('2 apps, settings of 1', receipt, 2), {
    'an empty receipt': () => receiptProblems('', receipt, 2),
    'no receipt': () => receiptProblems(undefined, receipt, 2),
    'no section': () => receiptProblems('2 apps, settings of 1', [], 2),
    'an empty plan': () => receiptProblems('0 apps', receipt, 0),
  }],
};

for (const [name, [right, empty]] of Object.entries(CHECKS)) {
  test(`the check of ${name} passes only when it had something to look at`, () => {
    assert.deepEqual(right(), []);
    for (const [what, check] of Object.entries(empty)) assert.notDeepEqual(check(), [], what);
  });
}

test('a run counts a check without an answer, and a run without a check, as failed', (t) => {
  // A hosted run would show the lines for a failed rehearsal as faults of this one.
  t.mock.method(console, 'log', () => {});
  assert.equal(new Checks().finish('An empty run'), 1);
  const checks = new Checks();
  checks.skip('the settings', 'there are none');
  assert.equal(checks.finish('A run that only skipped'), 1);
  const silent = new Checks();
  silent.report('something right', []);
  silent.report('something without an answer', undefined);
  assert.equal(silent.finish('A silent check'), 1);
});

test('a plan with a gap stops the run, whichever field is not there', () => {
  const text = readFileSync(new URL('./plan.json', import.meta.url), 'utf8');
  assert.equal(readPlan(text).programs.length, 10);
  const paths = ['kind', 'winget', 'name', 'before', 'after', 'choose', 'says', 'optionSays', 'saysAfterChoice', 'installs', 'start'].map((field) => ['programs', field])
    .concat(['name', 'windows', 'saved', 'says', 'earlier'].map((field) => ['settings', field]));
  for (const [list, field] of paths) {
    // Alone, as another program with the same field would not make up for it.
    const holders = JSON.parse(text)[list].flatMap((one, at) => (field in one ? [at] : []));
    assert.ok(holders.length > 0, `${field} is nowhere in the plan`);
    for (const at of holders) {
      const plan = JSON.parse(text);
      delete plan[list][at][field];
      assert.throws(() => readPlan(JSON.stringify(plan)), /the plan has gaps/, `${list}[${at}].${field}`);
    }
  }
  assert.throws(() => readPlan('{"programs":[],"settings":[]}'), /the plan has no "programs"/);
});

test('a screen is wrong when a program is twice there, in another group, uncounted, unknown or without words', () => {
  const wrong = (more, words) => assert.match(groupProblems({ ...screen, ...more }).join('\n'), words);
  const [ready, replace] = screen.groups;
  wrong({ groups: [ready, replace, { title: 'These stay behind', rows: [row('Reader', '', 'It stays')] }], counts: [1, 1, 1] }, /stands more than once: Reader in "Ready to install", Reader in "These stay behind"/);
  wrong({ groups: [{ ...ready, title: 'These stay behind' }, replace] }, /Reader stands in "These stay behind", not in "Ready to install"/);
  wrong({ counts: [1] }, /the numbers below the apps make 1, and the list has 2/);
  wrong({ groups: [{ ...ready, rows: [row('Reader'), row('Clock')] }, replace], counts: [3] }, /Clock is on the screen, and nobody saved it/);
  wrong({ groups: [ready, { ...replace, rows: [row('Writer')] }] }, /Writer stands in "Need a replacement", and nothing says why/);
});

test('a wrong answer is not taken for a right one', () => {
  assert.match(questionProblems([{ ...asked[0], marked: ['Cog'] }, asked[1]], programs).join(), /Cog is marked for Writer before the person chose/);
  assert.match(oneTimeProblems({ ...oneTime, rows: [...oneTime.rows, row('Clock', 'Need the one-time setup')] }).join(), /does not say "2 apps come from it"/);
  assert.match(settingProblems([listed[0], { ...listed[1], ticked: true }], settings).join(), /Writer can be ticked, and they have to stay/);
  assert.match(settingProblems([{ ...listed[0], ticked: null }, listed[1]], settings).join(), /Reader are not ticked/);
  assert.match(undoProblems(['Partly undone']).join(), /Partly undone/);
  assert.match(resultProblems({ ...title, heading: 'The setup did not finish' }, programs).join(), /did not finish/);
  for (const trouble of ['Some settings did not come back', 'Not all of it is done', '1 didn’t install']) {
    assert.match(resultProblems({ ...title, line: `${trouble}. 2 apps did not come` }, programs).join(), new RegExp(trouble));
    assert.match(resultProblems({ ...title, line: trouble }).join(), new RegExp(trouble));
  }
  assert.match(receiptProblems('2 apps', [...receipt, 'Left out, and still in the file'], 2).join(), /still in the file/);
  assert.match(sameProblems({ fresh, after, before: fresh, now: after, when: 'after the undo' }).join(), /after the undo, org\.example\.Reader came/);
  // A description of a program is no advice on how to install it.
  const { programs: planned } = readPlan(readFileSync(new URL('./plan.json', import.meta.url), 'utf8'));
  const alacritty = planned.filter(({ winget }) => winget === 'Alacritty.Alacritty');
  assert.equal(wordProblems([row('Alacritty', '', 'This system package needs a separate administrator approval. The terminal uses the host graphics stack.')], alacritty, 'says').length, 2);
});

test('the disk is compared both ways, with the bytes of the files', () => {
  const before = { ...nothing, flatpaks: ['org.example.Old'], files: { '~/.kept': 'a', '~/.edited': 'a', '~/.gone': 'a', '~/.new': null } };
  const now = { ...nothing, flatpaks: ['org.example.New'], commands: ['cog'], files: { '~/.kept': 'a', '~/.edited': 'b', '~/.gone': null, '~/.new': 'a' } };
  assert.deepEqual(whatChanged(before, before), []);
  assert.deepEqual(whatChanged(before, now), ['org.example.New came', 'org.example.Old went', 'cog came', '~/.edited is another one', '~/.gone went', '~/.new came']);
});

test('a program that crashes at its start or at its end is no program that works', () => {
  assert.deepEqual(startProblems({ ...started, code: 143, signal: null }), []);
  assert.match(startProblems({ ...started, asked: false, code: 0, signal: null }).join(), /ended by itself too early/);
  assert.match(startProblems({ ...started, asked: false, code: 139, signal: null, says: 'a\nlast words' }).join(), /crashed \(code 139\).*last words/);
  assert.match(startProblems({ ...started, signal: 'SIGSEGV' }).join(), /crashed/);
  assert.match(startProblems({ ...started, ended: false, signal: undefined }).join(), /did not end/);
});

test('a program that its starter opened outside the sandbox is found, and an older one or a mention of its name is not', () => {
  const now = [
    { pid: 1, says: '/usr/lib/cog/cog-editor\0' },
    { pid: 2, says: '/usr/lib/cog/cog-editor\0--new\0' },
    { pid: 3, says: 'grep\0cog\0' },
    { pid: 4, says: '' },
    { pid: 5, says: '/usr/libexec/xdg-cog-portal\0' },
  ];
  assert.deepEqual(openedBy('org.example.Cog', [1], now), [2]);
});

test('the command of a menu entry has no places for files, and belongs to the entry and not to one of its actions', () => {
  const entry = '[Desktop Entry]\nName=Cog\nExec=/usr/bin/flatpak run --file-forwarding org.example.Cog @@u %U @@\n\n[Desktop Action new]\nExec=cog --new\nNoDisplay=true\n';
  assert.equal(menuCommand(entry), '/usr/bin/flatpak run --file-forwarding org.example.Cog @@u  @@');
  assert.equal(menuCommand(entry.replace('Name=Cog', 'NoDisplay=true')), null);
  assert.equal(menuCommand('[Desktop Entry]\nExec=cog 100%%\nTerminal=true\n'), null);
});
