import { describe, it, expect } from 'vitest';
import { partialOnlyForUnrestoredSettings } from './apply-utils';

const skippedOff = { status: 'skipped', reason: 'restore_disabled' };

describe('partialOnlyForUnrestoredSettings', () => {
  it('treats a partial caused only by settings left unrestored as the person\'s choice', () => {
    expect(partialOnlyForUnrestoredSettings({ outcome: 'partial', settings: [skippedOff], actions: [{ status: 'installed' }] })).toBe(true);
  });

  it('keeps a real gap partial: a skipped app, a failed setting, another skip reason or a partial-making warning', () => {
    expect(partialOnlyForUnrestoredSettings({ outcome: 'partial', settings: [skippedOff], actions: [{ status: 'skipped' }] })).toBe(false);
    expect(partialOnlyForUnrestoredSettings({ outcome: 'partial', settings: [skippedOff, { status: 'failed' }] })).toBe(false);
    expect(partialOnlyForUnrestoredSettings({ outcome: 'partial', settings: [skippedOff, { status: 'skipped', reason: 'setting_unavailable' }] })).toBe(false);
    expect(partialOnlyForUnrestoredSettings({ outcome: 'partial', settings: [skippedOff], warnings: [{ code: 'config_not_carried' }] })).toBe(false);
  });

  it('says nothing about an outcome that is not partial, or a partial with no skipped setting', () => {
    expect(partialOnlyForUnrestoredSettings({ outcome: 'complete', settings: [skippedOff] })).toBe(false);
    expect(partialOnlyForUnrestoredSettings({ outcome: 'partial', settings: [] })).toBe(false);
  });
});
