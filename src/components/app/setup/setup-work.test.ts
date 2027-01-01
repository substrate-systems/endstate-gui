import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AppEvent } from '@/lib/apply-utils';
import { contentsOf } from '@/lib/save-contents';
import type { ProfileInspectionData } from '@/types';
import { lookingWork } from './setup-work';

const SAVED = 160;
const names = Array.from({ length: SAVED }, (_, i) => `Program ${i + 1}`);
const only = ['Colour Panel', 'Key Map', 'Shell Look'];
/** A save with many apps, and with settings of three apps that it does not have. The last row is no app. */
const contents = contentsOf({
  profile: { name: 'desk', capturedAt: '2026-01-01T12:00:00Z', manifestVersion: 1, manifestPath: 'desk.endstate' },
  summary: { appCount: SAVED, settingsRowCount: 4, verifiedSettingsAppCount: 4, unidentifiedSettingsRowCount: 0 },
  apps: names.map((name, i) => ({ id: `app:${i}`, manifestAppId: `program-${i}`, displayName: name, packageRefs: [`Example.${i}`], hasSettings: false })),
  settingsApps: [...only.map((name) => ({ name, id: `apps.${name.toLowerCase().replace(' ', '-')}` })), { name: 'Windows taskbar', id: 'windows-settings.taskbar' }]
    .map(({ id, name }) => ({ id: `settings:${id}`, displayName: name, associationStatus: 'not_in_profile' as const, ownerId: `owner:${id}`, appId: null, appIncluded: false, packageRefs: [], moduleIds: [id], candidateAppIds: [], capturedEntryCount: 1 })),
  warnings: [],
} satisfies ProfileInspectionData);
const named = (name: string): AppEvent => ({ app: name.toLowerCase().replace(/ /g, '-'), name, action: 'Already here', statusKey: 'present' });
const look = (events: AppEvent[]) => lookingWork({ sub: '', contents, events }).items;
const bright = (events: AppEvent[]) => look(events).filter((item) => item.look !== 'wait').map(({ name }) => name).sort();

describe('the board while Endstate looks at this computer', () => {
  it('has from the start the apps that the engine adds for settings, so that none comes later', () => {
    const start = look([]);
    expect(start).toHaveLength(SAVED + only.length);
    expect(start.every((item) => item.look === 'wait')).toBe(true);
    expect(look([...names, ...only].map(named)).map(({ key }) => key)).toEqual(start.map(({ key }) => key));
  });

  it('has settings whose app is not in the save after all apps, and counts them as none', () => {
    expect(look([]).slice(-only.length).map(({ name, spoken }) => [name, spoken])).toEqual(only.map((name) => [name, `${name}, settings only`]));
    const { below } = lookingWork({ sub: '', contents, events: only.map(named) });
    expect(renderToStaticMarkup(below as ReactElement)).toContain(`data-label="Install ${SAVED} apps"`);
  });

  it('knows settings by what the engine calls them, and not by a name that another app has too', () => {
    expect(bright([{ ...named('Key Map'), app: 'another-key-map' }])).toEqual([]);
  });

  it('lights up only what the engine named, and gives the newest one the ring', () => {
    expect(bright([named('Program 7'), named('Key Map')])).toEqual(['Key Map', 'Program 7']);
    expect(look([named('Program 7'), named('Key Map')]).filter((item) => item.look === 'busy').map(({ name }) => name)).toEqual(['Key Map']);
  });
});
