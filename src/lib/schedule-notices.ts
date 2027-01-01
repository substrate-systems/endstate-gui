/**
 * The lines below the doors of the start screen: what the daily check and the upload of a saved version
 * report. Each fact has its own line, and none hides another. The words come from `schedule status` alone,
 * and no line says that all is well.
 */

import type { ScheduleStatusData } from '../types';
import { DAILY_CHECK } from './manage-names';
import { formatCount } from './pluralize';
import { driftStateFromStatus } from './schedule-bridge';

const THE_CHECK = `The ${DAILY_CHECK.toLowerCase()}`;

export interface ScheduleNotice {
  id: 'check' | 'changes' | 'save' | 'upload' | 'setup' | 'key';
  tone: 'warn' | 'muted';
  text: string;
  /** When the check or the setup ran. */
  at?: string;
  /** Where the person can act on it. */
  act?: 'settings' | 'sign-in' | 'backup' | 'manage' | 'save' | 'history' | 'key';
}

export interface BackupServiceKind {
  /** Whether the service is Endstate Cloud, so that its name and its subscription may be spoken of. */
  managed: boolean;
  providerKind: 'endstate-cloud' | 'self-hosted' | 'unknown';
}

interface StartScreen extends BackupServiceKind {
  /** Whether the start screen has the door that shows the changes. */
  canManage: boolean;
}

export function scheduleNotices(status: ScheduleStatusData | null | undefined, { canManage, ...service }: StartScreen): ScheduleNotice[] {
  const lastRun = status?.lastRun;
  if (!(status?.enabled || status?.saveChanges) || !lastRun) return [];
  const at = lastRun.timestampUtc;

  const failed = lastRun.status === 'failed' || !!lastRun.error;
  // What the upload reports, without the result of the check.
  const upload = driftStateFromStatus({
    ...status, lastRun: { ...lastRun, status: failed ? 'completed' : lastRun.status, verify: undefined, error: undefined },
  });
  if (upload.kind === 'capture-pending') return [{ id: 'check', tone: 'muted', text: `${THE_CHECK} is running`, at }];

  const notices: ScheduleNotice[] = [];
  if (failed) notices.push({ id: 'check', tone: 'warn', text: `${THE_CHECK} did not finish`, at, act: 'settings' });
  const changes = lastRun.status === 'failed' ? 0 : lastRun.verify?.summary?.fail ?? lastRun.verify?.drifted?.length ?? 0;
  if (changes > 0) {
    notices.push({ id: 'changes', tone: 'warn', text: `${THE_CHECK} found ${formatCount(changes, 'change')}`, at, act: canManage ? 'manage' : 'save' });
  }
  if (lastRun.save?.status === 'failed') {
    notices.push({ id: 'save', tone: 'warn', text: `${THE_CHECK} could not save what changed`, at, act: canManage ? 'manage' : 'save' });
  }
  const line = uploadLine(upload.kind, status.pendingUpload?.count ?? 1, service);
  const unknown = upload.kind === 'local-only' && (failed || !status.autoPush);
  if (line && !unknown) notices.push({ id: 'upload', at, ...line });
  return notices;
}

function uploadLine(
  kind: ReturnType<typeof driftStateFromStatus>['kind'], count: number, { managed, providerKind }: BackupServiceKind,
): Pick<ScheduleNotice, 'tone' | 'text' | 'act'> | null {
  const service = providerKind === 'self-hosted' ? 'self-hosted backup service' : 'backup service';
  switch (kind) {
    case 'upload-pending': return { tone: 'muted', text: count > 1 ? `${count} uploads pending` : 'Upload pending' };
    case 'sign-in-required':
      return { tone: 'warn', text: count > 1 ? `Sign in to upload ${count} saves` : 'Sign in to upload your save', act: 'sign-in' };
    case 'subscription-required':
      return { tone: 'warn', text: managed ? 'Subscription required to upload' : `Upload restricted by your ${service}`, act: 'backup' };
    case 'setup-required':
      return {
        tone: 'warn', act: 'backup',
        text: managed ? 'Open Endstate Cloud and save your first Cloud version' : `Your ${service} needs an initial saved version`,
      };
    case 'upload-uncertain':
      return {
        tone: 'warn', act: 'backup',
        text: `${managed ? 'Endstate Cloud' : 'Your backup service'} may have saved this version — automatic retry is paused to avoid duplicates; check it, or save a new version manually`,
      };
    case 'upload-failed': return { tone: 'warn', text: count > 1 ? `${count} uploads failed` : 'Upload failed', act: 'backup' };
    case 'offline':
      return {
        tone: 'muted',
        text: count > 1 ? `Offline — ${count} local versions saved; uploads will retry` : 'Offline — local version saved; Cloud upload will retry',
      };
    case 'local-only': return { tone: 'muted', text: 'Saved locally only' };
    default: return null;
  }
}
