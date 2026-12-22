import { describe, expect, it } from 'vitest';
import type { ApplyAction } from '@/types';
import { moduleNamesFromActions, nameModulesInText } from './module-names';

const action = (id: string, moduleId: string, name?: string): ApplyAction => ({
  id,
  status: 'to_install',
  ...(name ? { name } : {}),
  mapping: { class: 'exact', moduleId },
});

describe('nameModulesInText', () => {
  const names = moduleNamesFromActions([
    action('notepad', 'apps.notepad-plus-plus', 'Notepad++'),
    action('git', 'apps.git', 'Git'),
    action('git-lfs', 'apps.git-lfs', 'Git LFS'),
    action('nameless', 'apps.nameless'),
    action('loose', ''),
  ]);

  it('replaces the module ids of the run with the app names', () => {
    expect(nameModulesInText('Settings of apps.notepad-plus-plus have no restore entries for linux.', names))
      .toBe('Settings of “Notepad++” have no restore entries for linux.');
  });

  it('marks where a name starts and ends inside the engine sentence', () => {
    const odd = moduleNamesFromActions([action('editor', 'apps.editor', 'Photo\n\u202Eeditor')]);
    expect(odd.get('apps.editor')).toBe('Photo editor');
    expect(nameModulesInText('Settings of apps.editor are skipped', odd)).toBe('Settings of “Photo editor” are skipped');
  });

  it('never cuts a longer id short', () => {
    expect(nameModulesInText('apps.git-lfs and apps.git are skipped', names)).toBe('“Git LFS” and “Git” are skipped');
    expect(nameModulesInText('apps.github is skipped', names)).toBe('apps.github is skipped');
  });

  it('keeps an id that the run names no app for', () => {
    expect(nameModulesInText('Settings of apps.nameless are skipped', names)).toBe('Settings of apps.nameless are skipped');
    expect(names.has('')).toBe(false);
  });
});
