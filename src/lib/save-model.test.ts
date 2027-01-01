import { describe, expect, it } from 'vitest';
import type { CapturedApp } from '@/types';
import { answerOf, app, lost, module } from '@/test/save-answer';
import { forgetKnownApps, noteProgram, rememberApps } from './known-apps';
import { labelsOf, lacksOf, readAnswer, type SaveAnswer } from './save-model';

const rowsOf = (answer: SaveAnswer) => readAnswer(answer).rows;

describe('the rows of an answer', () => {
  it('are its apps, with the settings that it names for each of them, and the settings that no app has', () => {
    const rows = rowsOf(answerOf(
      [app('Notes', { moduleIds: ['apps.notes', 'apps.suite'], settingIdsByModule: { 'apps.notes': ['font'] }, keepsSettingIds: { 'apps.suite': ['theme'] } }), app('Paint')],
      [module('Notes'), module('Suite'), module('Studio'), module('Taskbar', { id: 'windows-settings.taskbar' }), module('Panel', { id: 'desktop.panel' }), module('Fonts', { id: 'fonts.all' })],
    ));
    expect(rows.map((row) => [row.name, row.kind, row.excludeId, row.modules, row.preferences])).toEqual([
      ['Notes', 'app', 'winget:Example.Notes', ['apps.notes', 'apps.suite'], [{ module: 'apps.notes', id: 'font' }, { module: 'apps.suite', id: 'theme' }]],
      ['Paint', 'app', 'winget:Example.Paint', [], []],
      ['Settings of Studio', 'settings-only', 'apps.studio', ['apps.studio'], []],
      ['Taskbar', 'windows', 'windows-settings.taskbar', ['windows-settings.taskbar'], []],
      ['Panel', 'desktop', 'desktop.panel', ['desktop.panel'], []],
      ['Fonts', 'other', 'fonts.all', ['fonts.all'], []],
    ]);
  });

  it('have for settings alone the icon that the engine sends, else the one of their program, and none that is not known', () => {
    const icon = (letter: string) => `data:image/png;base64,${letter.repeat(8)}`;
    forgetKnownApps();
    rememberApps([{ source: 'winget', ref: 'Example.Studio', name: 'Studio', icon: icon('A') }]);
    noteProgram({ name: 'Camera', icon: icon('B') });
    const answer = answerOf([app('Notes')], [module('Studio'), module('Camera'), module('Panel'), module('Sketch'), module('Taskbar', { id: 'windows-settings.taskbar' })]);
    const rows = rowsOf({ ...answer, modulesWithoutApp: answer.modulesWithoutApp!.map((one) => (one.id === 'apps.sketch' ? { ...one, icon: icon('C') } : one)) });
    forgetKnownApps();
    expect(rows.map((row) => [row.name, row.icon])).toEqual([
      ['Notes', undefined], ['Settings of Studio', icon('A')], ['Settings of Camera', icon('B')], ['Settings of Panel', undefined], ['Settings of Sketch', icon('C')], ['Taskbar', undefined],
    ]);
    // The icon says what they are. It makes them no part of an app.
    expect(rows[1]).toMatchObject({ kind: 'settings-only', modules: ['apps.studio'] });
  });

  it('have settings that could not be saved, and none that are not there', () => {
    const rows = rowsOf(answerOf([], [module('Studio', lost('not_readable')), module('Taskbar', { id: 'windows-settings.taskbar', ...lost('not_readable') }), module('Gone', lost('required_file_missing')), module('None', lost('not_found'))]));
    expect(rows.map((row) => row.name)).toEqual(['Settings of Studio', 'Taskbar']);
  });

  it('have settings that only a warning of the discovery names', () => {
    const rows = rowsOf({ ...answerOf([]), discovery: { warnings: [{ code: 'settings_linux_variant_missing', itemId: 'shell' }, { code: 'source_failed', source: 'flatpak-applications' }] } });
    expect(rows.map((row) => [row.name, row.excludeId])).toEqual([['Settings of shell', 'apps.shell']]);
  });

  it('are one for each id, and the two sources of Winget are one', () => {
    const keys = (...apps: CapturedApp[]) => rowsOf(answerOf(apps)).map((row) => row.key);
    expect(keys(app('Notes'), app('Notes', { source: 'flatpak' }))).toEqual(['app:winget:Example.Notes', 'app:flatpak:Example.Notes']);
    expect(keys(app('Notes'), app('Notes', { source: 'msstore' }))).toEqual(['app:winget:Example.Notes']);
  });

  it('say the package as it is, and the id when there is no name', () => {
    expect(rowsOf(answerOf([app('Mail', { excludeId: 'winget:Example.Mail%2C 100%25' })]))[0]).toMatchObject({ package: 'Example.Mail, 100%', excludeId: 'winget:Example.Mail%2C 100%25' });
    expect(rowsOf(answerOf([app('Mail', { name: '' })]))[0].name).toBe('Example.Mail');
  });

  it.each([
    [{}, 'Winget'],
    [{ source: 'nix', excludeId: 'apt:notes', names: ['apt:notes', 'other:notes'] }, 'apt'],
    [{ source: 'flatpak', names: ['flatpak:org.example.Notes', 'apt:notes'] }, 'Flatpak and apt'],
    [{ source: 'msstore' }, 'Microsoft Store'],
    [{ source: 'nix', excludeId: 'nix:notes', names: ['nix:notes', 'nix_user:notes', 'other:notes'] }, 'Nix'],
    [{ source: undefined, excludeId: 'notes', names: ['notes'] }, 'Its program, not a package manager'],
    [{ excludeId: 'uninstall_list:Notes_is1', names: ['uninstall_list:Notes_is1'] }, 'Its program, not a package manager'],
  ])('say where the app is from by its names: %o', (more, foundBy) => {
    expect(rowsOf(answerOf([app('Notes', more)]))[0].foundBy).toBe(foundBy);
  });

  it('have the icon, the maker and the version, and drop only an icon that is no PNG data address', () => {
    const only = (more: Partial<CapturedApp>) => rowsOf(answerOf([app('Notes', more)]))[0];
    expect(only({ icon: 'data:image/png;base64,AAAA', maker: ' Example \n Works ', version: '1.2.3' })).toMatchObject({ icon: 'data:image/png;base64,AAAA', maker: 'Example Works', version: '1.2.3' });
    expect(only({ icon: 'https://example.com/icon.png', version: '1.2.3' })).toMatchObject({ icon: undefined, version: '1.2.3', name: 'Notes' });
    expect(only({})).toMatchObject({ icon: undefined, maker: undefined, version: undefined });
  });
});

describe('what an answer lacks', () => {
  it('is the first field that Save needs', () => {
    const whole = answerOf([app('Notes')]);
    const without = (field: keyof CapturedApp) => ({ ...whole, appsIncluded: [whole.appsIncluded![0], { ...whole.appsIncluded![0], [field]: undefined }] });
    expect(lacksOf(whole)).toBeNull();
    expect(lacksOf(answerOf([]))).toBeNull();
    expect(lacksOf({ ...whole, appsIncluded: undefined })).toBe('appsIncluded');
    expect(lacksOf({ ...whole, modulesWithoutApp: undefined })).toBe('modulesWithoutApp');
    for (const field of ['excludeId', 'names', 'moduleIds'] as const) expect(lacksOf(without(field))).toBe(field);
  });
});

describe('what to call the rows', () => {
  const words = (...apps: CapturedApp[]) => [...labelsOf(rowsOf(answerOf(apps))).values()];
  it('is the name, and more of it when two have the same words', () => {
    expect(words(app('Notes'), app('Paint'))).toEqual(['Notes', 'Paint']);
    expect(words(app('Notes'), app('Notes', { source: 'flatpak' }))).toEqual(['Notes from Winget', 'Notes from Flatpak']);
    expect(words(app('Notes'), app('notes', { id: 'Sample.Notes' }))).toEqual(['Notes (Example.Notes)', 'notes (Sample.Notes)']);
    expect(words(app('Notes'), app('Notes', { excludeId: 'uninstall_list:Notes_is1' }))).toEqual(['Notes from Winget', 'Notes (Notes_is1)']);
    // The two places of Nix have one name, and can have the same package.
    expect(words(app('Notes', { source: 'nix', id: 'notes' }), app('Notes', { source: 'nix_user', id: 'notes' }))).toEqual(['nix:notes', 'nix_user:notes']);
    // The name of the third is what another tile would say.
    expect(words(app('Notes'), app('Notes', { source: 'flatpak', id: 'org.example.Notes' }), app('Notes from Winget'))).toEqual(['Notes (Example.Notes)', 'Notes from Flatpak', 'Notes from Winget from Winget']);
  });
});
