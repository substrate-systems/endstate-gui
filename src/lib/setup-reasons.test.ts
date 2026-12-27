import { describe, expect, it } from 'vitest';
import type { ApplyAction } from '@/types';
import { engineNote, programIdentity, programNames, skippedReason } from './setup-reasons';

const NOTE = 'Not installed. It ships with the desktop app and cannot be installed from here.';
// The message repeats the module id and the note, which a row shows in its own places.
const skipped = (more: Partial<ApplyAction> = {}, mapping: object = {}): ApplyAction => {
  const reason = more.reason ?? 'unsupported_on_linux';
  return {
    id: 'example-tool', ref: null, driver: 'catalog', name: 'Example Tool', status: 'skipped', reason,
    message: `No linux install in the catalogue (module apps.example-tool): ${NOTE}`, ...more,
    mapping: { sourceId: 'winget:Example.Tool', reason, class: 'unsupported', moduleId: 'apps.example-tool', note: NOTE, ...mapping },
  } as ApplyAction;
};
const said = (action: ApplyAction) => skippedReason(action, [action]);

describe('why an app does not come', () => {
  it('is said once, without the module id', () => {
    expect(said(skipped({}, { note: undefined }))).toEqual(['This app is unavailable on Linux.']);
    // A note on an app with no install here says so already, and better.
    expect(said(skipped())).toEqual([NOTE]);
  });

  it('is the sentence of the engine for a code that this version does not know', () => {
    expect(said(skipped({ reason: 'held_back', message: `Held back by the catalogue (module apps.example-tool): ${NOTE}` }))).toEqual(['Held back by the catalogue', NOTE]);
  });

  it('is on one line, without characters that show nothing', () => {
    expect(said(skipped({}, { note: 'Ask\u2800 again\n later.' }))).toEqual(['Ask again later.']);
  });

  it.each([
    ['backend_unavailable', 'This computer is not set up for it yet.'],
    ['build_failed', "Couldn't download or build this app."],
    ['file_conflict', 'Another app already provides one of its files.'],
  ])('reads %s in plain words', (reason, text) => {
    expect(said(skipped({ reason, message: undefined }, { note: undefined }))).toEqual([text]);
  });

  it.each([
    ['Not installed. You can choose a counterpart instead: name one of the suggestions in your choices file, or leave it out.', 'Not installed. You can choose a counterpart instead.'],
    ['Not installed. You can choose a counterpart instead: name one in your choices file. Example Disc needs an administrator step.', 'Not installed. You can choose a counterpart instead. Example Disc needs an administrator step.'],
    ['Not installed. Name one in your choices file.', 'Not installed.'],
    ['Not installed. Start it yourself: run `example-tool --login`.', 'Not installed. Start it yourself: run `example-tool --login`.'],
  ])('leaves out the choices file of the command line and nothing else: %s', (note, shown) => {
    const action = skipped({}, { note });
    expect(engineNote(action, programNames([action]))).toBe(shown);
  });
});

describe('the name of what does not come', () => {
  // The engine names such a row by its `<manager>:<name>` identity, id, name and sourceId alike.
  const one = 'xbps:example-container-toolkit';
  const ofPackage = (reason?: string) => skipped({ id: one, name: one, message: undefined, reason }, { sourceId: one, moduleId: '', note: undefined });

  it('is the package with its manager beside it, and the words speak of a package', () => {
    expect(programIdentity(ofPackage())).toEqual({ name: 'example-container-toolkit', manager: 'xbps', noun: 'package' });
    expect(said(ofPackage())).toEqual(['This package is unavailable on Linux.']);
    expect(said(ofPackage('excluded_by_profile'))).toEqual(['You chose to skip this package.']);
  });

  it('is the id of an app without a name, and not its package on the other system', () => {
    expect(programIdentity(skipped({ id: 'tool', name: undefined }))).toMatchObject({ name: 'tool', noun: 'app' });
  });
});
