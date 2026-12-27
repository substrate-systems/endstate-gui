import { describe, expect, it } from 'vitest';
import { canSelectById, unclearIdMessage, type SetupApp } from './unclear-ids';

const message = (apps: SetupApp[], waits?: 'source' | 'network') => unclearIdMessage(apps, waits);

describe('canSelectById', () => {
  it('takes no id that is empty, contains a comma or has a space at its start or end', () => {
    expect(['editor', 'my editor'].every(canSelectById)).toBe(true);
    expect(['', 'a,b', ' a', 'a '].some(canSelectById)).toBe(false);
  });
});

describe('unclearIdMessage', () => {
  it('names the app and both ways on', () => {
    expect(message([{ id: 'browser', name: 'Browser' }, { id: 'editor,player', name: 'Editor and player' }])).toBe(
      'Endstate cannot leave out apps of this setup, because “Editor and player” has an unclear “id” in the setup file. '
      + 'Select all apps, or correct that “id”: it must not be empty, contain a comma, or start or end with a space.',
    );
  });

  it('asks nobody to select all apps when one comes from another source', () => {
    expect(message([{ id: 'a,b', name: 'One' }, { id: 'c,d', name: 'Two' }], 'source')).toBe(
      'Endstate cannot run this setup, because an app comes from another source than usual and “One” and “Two” have an unclear “id” in the setup file. '
      + 'Correct each “id”: it must not be empty, contain a comma, or start or end with a space.',
    );
  });

  it('says so of an app that has its place on a network', () => {
    expect(message([{ id: 'a,b', name: 'One' }], 'network')).toMatch(/^Endstate cannot run this setup, because an app has its place on a network and “One” has an unclear “id”/);
  });

  it('names three apps and counts the rest', () => {
    const apps = ['One', 'Two', 'Three', 'Four', 'Five'].map((name) => ({ id: `${name},`, name }));
    expect(message(apps.slice(0, 3))).toContain('because “One”, “Two” and “Three” have an unclear');
    expect(message(apps)).toContain('because “One”, “Two”, “Three” and 2 more have an unclear');
  });

  it('shows the id of an app without a name, with the space that makes it unclear', () => {
    expect(message([{ id: 'editor,player' }])).toContain('because “editor,player” has an unclear');
    expect(message([{ id: 'tools ', name: '\u200B' }])).toContain('because “tools\u00A0” has an unclear');
  });

  it('adds the id when another app has the same name', () => {
    expect(message([{ id: 'editor', name: 'Editor' }, { id: 'editor,beta', name: 'Editor' }])).toContain('because “Editor” (“editor,beta”) has an unclear');
    expect(message([{ id: 'editor', name: 'Editor' }, { id: '', name: 'Editor' }])).toContain('because “Editor” (empty “id”) has an unclear');
  });

  it('names an app with an empty id by its package, or says that it has no name', () => {
    expect(message([{ id: null, ref: 'Vendor.Editor' }])).toContain('because “Vendor.Editor” has an unclear');
    expect(message([{ id: '' }])).toContain('because an app without a name has an unclear');
  });

  it('names an app once, and each app of an id that several share', () => {
    const shared = { id: 'a,b', name: 'Editor' };
    expect(message([shared, { ...shared }, { id: 'a,b', name: 'Player' }])).toContain('because “Editor” and “Player” have an unclear');
  });

  it('keeps a name of the setup inside its quotation marks and on one line', () => {
    expect(message([{ id: 'a,b', name: 'Editor”.\nSelect "all"' }])).toContain("because “Editor'. Select 'all'” has an unclear");
  });
});
