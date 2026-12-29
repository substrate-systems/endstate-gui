import { describe, expect, it } from 'vitest';
import type { CapturedApp } from '@/types';
import { descriptionOf, lookOf } from './app-look';
import { parseScan } from './manage-answer';
import { readAnswer } from './save-model';

const said = { description: ' Takes \n notes ', descriptionBy: 'package' };

describe('what an app is', () => {
  it('is one line, and names the words of a package', () => {
    expect(lookOf(said)).toMatchObject({ description: 'Takes notes', fromPackage: true });
    expect(lookOf({ description: 'Takes notes', descriptionBy: 'endstate' }).fromPackage).toBeUndefined();
  });

  it('comes from the first that has it, with whose words it has', () => {
    expect(descriptionOf(lookOf({ descriptionBy: 'package' }), undefined, lookOf({ description: 'An editor' }))).toEqual({ description: 'An editor' });
  });

  it('reaches Save and Manage', () => {
    const app = { id: 'Example.Notes', name: 'Notes', excludeId: 'winget:Example.Notes', names: ['winget:Example.Notes'], moduleIds: [], ...said } as unknown as CapturedApp;
    const want = { description: 'Takes notes', fromPackage: true };
    expect(readAnswer({ appsIncluded: [app], modulesWithoutApp: [] } as unknown as Parameters<typeof readAnswer>[0]).rows[0]).toMatchObject(want);
    expect(parseScan({ sources: [], apps: [{ source: 'winget', ref: 'Example.Notes', name: 'Notes', ...said }] }).apps[0]).toMatchObject(want);
  });
});
