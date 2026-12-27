import { describe, it, expect } from 'vitest';
import type { ScheduleStatusData } from '../types';
import { scheduleNotices } from './schedule-notices';

const MANAGED = { managed: true, providerKind: 'endstate-cloud' as const, canManage: true };
const AT = '2031-05-04T09:00:00Z';

function status(lastRun: Record<string, unknown> = {}, more: Partial<ScheduleStatusData> = {}): ScheduleStatusData {
  return {
    enabled: true,
    autoPush: true,
    pendingUpload: { pending: false, lastOutcome: 'pushed' },
    lastRun: { schemaVersion: '1.0', runId: 'run-1', timestampUtc: '2031-05-04T09:00:00Z', status: 'completed', ...lastRun } as never,
    ...more,
  };
}

const drifted = { verify: { summary: { total: 9, pass: 6, fail: 3 } } };
const texts = (data: ScheduleStatusData | null) => scheduleNotices(data, MANAGED).map((notice) => notice.text);

describe('lines about the daily check and the uploads', () => {
  it.each<[string, ScheduleStatusData | null]>([
    ['there is no schedule', null],
    ['the check never ran', status({}, { lastRun: null })],
    ['the check is off, also with an old failure', status({ status: 'failed' }, { enabled: false })],
    ['the last run ended well', status()],
    ['nobody asked for an upload', status({}, { autoPush: false, pendingUpload: undefined })],
  ])('has none when %s', (_name, data) => {
    expect(scheduleNotices(data, MANAGED)).toEqual([]);
  });

  it('says how many changes the check found, and leads to Manage, or to a new save without that door', () => {
    const line = { id: 'changes', tone: 'warn', text: 'The daily check found 3 changes', at: AT };
    expect(scheduleNotices(status(drifted), MANAGED)).toEqual([{ ...line, act: 'manage' }]);
    expect(scheduleNotices(status(drifted), { ...MANAGED, canManage: false })).toEqual([{ ...line, act: 'save' }]);
    expect(texts(status({ verify: { drifted: ['a'] } }))).toEqual(['The daily check found 1 change']);
  });

  it('says that what changed could not be saved, also when only the automatic save is on', () => {
    const failed = { save: { status: 'failed', reason: 'write_failed' } };
    const line = { id: 'save', tone: 'warn', text: 'The daily check could not save what changed', at: AT };
    expect(scheduleNotices(status(failed, { enabled: false, saveChanges: true, autoPush: false, pendingUpload: undefined }), MANAGED)).toEqual([{ ...line, act: 'manage' }]);
    expect(scheduleNotices(status(failed), { ...MANAGED, canManage: false })).toEqual([{ ...line, act: 'save' }]);
    expect(scheduleNotices(status({ save: { status: 'saved' } }, { enabled: false, saveChanges: true }), MANAGED)).toEqual([]);
    expect(scheduleNotices(status(failed, { enabled: false, saveChanges: false }), MANAGED)).toEqual([]);
  });

  it('says that the check did not finish', () => {
    for (const run of [{ status: 'failed' }, { status: undefined, error: { code: 'X', message: 'x' } }]) {
      expect(scheduleNotices(status(run), MANAGED)).toEqual([
        { id: 'check', tone: 'warn', text: 'The daily check did not finish', at: '2031-05-04T09:00:00Z', act: 'settings' },
      ]);
    }
  });

  it('says only that a check runs while it runs', () => {
    expect(texts(status({ status: 'running', ...drifted }, { pendingUpload: { pending: true, lastOutcome: 'auth_required' } })))
      .toEqual(['The daily check is running']);
  });

  it('shows an upload that waits for sign-in also after changes', () => {
    const data = status(drifted, { pendingUpload: { pending: true, lastOutcome: 'auth_required' } });
    expect(scheduleNotices(data, MANAGED)).toEqual([
      { id: 'changes', tone: 'warn', text: 'The daily check found 3 changes', at: AT, act: 'manage' },
      { id: 'upload', tone: 'warn', text: 'Sign in required to upload', at: AT, act: 'sign-in' },
    ]);
  });

  it('shows a failed check and a waiting upload, one line each', () => {
    const data = status({ status: 'failed' }, { pendingUpload: { pending: true, count: 2, lastOutcome: 'auth_required' } });
    expect(texts(data)).toEqual(['The daily check did not finish', 'Sign in required to upload 2 versions']);
  });

  it('does not guess about uploads when the check failed and the engine does not report them', () => {
    expect(texts(status({ status: 'failed' }, { pendingUpload: undefined }))).toEqual(['The daily check did not finish']);
  });

  it.each([
    ['upload pending', { pending: true }, 'Upload pending'],
    ['several pending', { pending: true, count: 3 }, '3 uploads pending'],
    ['subscription', { pending: true, lastOutcome: 'subscription_required' }, 'Subscription required to upload'],
    ['first version', { pending: true, lastOutcome: 'setup_required' }, 'Open Endstate Cloud and save your first Cloud version'],
    ['failed', { pending: true, lastOutcome: 'error' }, 'Upload failed'],
    ['several failed', { pending: true, count: 2, lastOutcome: 'error' }, '2 uploads failed'],
    ['offline', { pending: true, lastOutcome: 'offline' }, 'Offline — local version saved; Cloud upload will retry'],
  ])('keeps the words for an upload: %s', (_name, pendingUpload, text) => {
    expect(texts(status({}, { pendingUpload: pendingUpload as never }))).toEqual([text]);
  });

  it('names no Cloud and no subscription of Endstate for another service', () => {
    const data = status({}, { pendingUpload: { pending: true, lastOutcome: 'subscription_required' } });
    expect(scheduleNotices(data, { managed: false, providerKind: 'self-hosted', canManage: true })[0].text).toBe('Upload restricted by your self-hosted backup service');
    expect(scheduleNotices(data, { managed: false, providerKind: 'unknown', canManage: true })[0].text).toBe('Upload restricted by your backup service');
  });

  it('says that the upload is not known when the person asked for uploads and the engine is silent', () => {
    expect(texts(status({}, { pendingUpload: undefined }))).toEqual(['Saved locally only']);
  });
});
