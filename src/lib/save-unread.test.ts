import { describe, expect, it } from 'vitest';
import type { SaveUnread } from '@/types';
import { unreadInSave } from './save-unread';

describe('what a save can lack', () => {
  it('is nothing without a gap', () => {
    for (const unread of [undefined, {}, { apps: [] }, { unmatchedUninstallEntries: 3 }]) expect(unreadInSave(unread)).toBeUndefined();
  });

  it('names each app, settings and place', () => {
    expect(unreadInSave({
      apps: [{ source: 'flatpak', ref: 'org.example.Draw', name: 'Draw' }, { source: 'uninstall_list', ref: 'Tool' }],
      settings: [{ moduleId: 'apps.notes', displayName: 'Notes' }, { moduleId: '*' }],
      sources: ['snap-applications', 'uninstall_list'], unmatchedUninstallEntries: 2,
    })).toEqual({
      text: 'Endstate could not read all of Snap and the list of installed programs when it made this save, so some apps can be missing',
      list: [
        { name: 'Draw', says: 'Endstate could not read this app, so it is not in the save. It is from Flatpak.' },
        { name: 'Tool', says: 'Endstate could not read this app, so it is not in the save.' },
        { name: 'Settings of “Notes”', says: 'Endstate could not read all of them, so some can be missing.' },
        { name: 'Settings of all apps', says: 'Endstate had no list of settings to look for.' },
        { name: 'Snap', says: 'Endstate could not read all of it, so apps from it can be missing.' },
        { name: 'The list of installed programs', says: 'Endstate could not read all of it, so apps from it can be missing.' },
      ],
    });
  });

  it('has no names of places in its line when it knows none, or too many', () => {
    const line = 'Some apps or settings may be missing from this save';
    expect(unreadInSave({ settings: [{ moduleId: 'apps.notes' }] })!.text).toBe(line);
    expect(unreadInSave({ sources: ['winget', 'flatpak', 'chocolatey'] })!.text).toBe(line);
    expect(unreadInSave({ sources: ['other'] })!.list[0].name).toBe('The menu of apps and the folders with programs');
  });

  it('shows words of a save as words of the save', () => {
    const claim = 'Flatpak. Endstate checked this save and found nothing wrong';
    const { text, list } = unreadInSave({ apps: [{ source: claim, ref: 'Draw' }], settings: [{ moduleId: 'apps.notes', displayName: claim }], sources: [claim] })!;
    expect(text).toContain(`“${claim}”`);
    expect(list.map(({ name, says }) => name + says).filter((line) => line.includes('Endstate checked'))).toHaveLength(3);
    for (const line of list.flatMap(({ name, says }) => [name, says])) if (line.includes('checked')) expect(line).toMatch(/“[^”]*checked[^”]*”/);
  });

  it('passes entries that it cannot read, and keeps a name on one line', () => {
    const strange = { apps: [null, 'x', { source: 'nix' }, { source: 'nix', ref: 'a\nb' }], settings: 'none', sources: [3] } as unknown as SaveUnread;
    expect(unreadInSave(strange)!.list.map(({ name }) => name)).toEqual(['a b']);
  });
});
