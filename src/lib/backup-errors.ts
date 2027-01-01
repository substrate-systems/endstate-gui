/**
 * Friendly headline / body / CTA mapping for hosted-backup engine errors.
 *
 * The engine's error envelope is precise but speaks the CLI's language — its
 * `remediation` field often suggests `Run `endstate backup ...` and retry`,
 * which is useless inside the GUI. This module maps the well-known codes to
 * GUI-appropriate copy and a contextual CTA action (retry / reauth /
 * manage-billing / dismiss) the caller can wire to its own handlers.
 *
 * Unknown codes fall through to the engine's `message`; the engine's
 * `remediation` is suppressed only when it's CLI-flavoured.
 *
 * Mirrors `src/components/app/auth/auth-errors.ts`.
 */
import type { BackupCommandError } from '@/lib/backup-bridge';
import { leftOutText } from '@/lib/cloud-save';
import { adviceText } from '@/lib/setup-text';

export type FriendlyBackupErrorTone = 'info' | 'warning' | 'error';

export type FriendlyBackupErrorCtaAction =
  | 'retry'
  | 'reauth'
  | 'manage-billing'
  | 'dismiss';

export interface FriendlyBackupErrorCta {
  label: string;
  action: FriendlyBackupErrorCtaAction;
}

export interface FriendlyBackupError {
  headline: string;
  body?: string;
  cta?: FriendlyBackupErrorCta;
  tone: FriendlyBackupErrorTone;
  /** It names files, so it waits until the person closes it. */
  stays?: boolean;
}

const NETWORK_ERROR_CODES: ReadonlySet<string> = new Set([
  'BACKEND_UNREACHABLE',
  'RATE_LIMITED',
  'BACKEND_ERROR',
  'INTERNAL_ERROR',
]);

export function isNetworkErrorCode(code?: string): boolean {
  return code != null && NETWORK_ERROR_CODES.has(code);
}

/** The online backup refused a copy because it has no room for it. */
export const isStorageFull = (failure: unknown): boolean => (failure as { code?: unknown } | null)?.code === 'STORAGE_QUOTA_EXCEEDED';

export function friendlyBackupError(
  err: BackupCommandError | { code?: string; message: string; remediation?: string; detail?: Record<string, unknown> },
  options: { providerKind?: 'endstate-cloud' | 'self-hosted' | 'unknown' } = {},
): FriendlyBackupError {
  const providerKind = options.providerKind ?? 'endstate-cloud';
  const managedService = providerKind === 'endstate-cloud';
  const selfHostedService = providerKind === 'self-hosted';
  const serviceName = managedService
    ? 'Endstate Cloud'
    : selfHostedService ? 'your self-hosted backup service' : 'your backup service';
  // None of the files can come to this computer, so another try does not help.
  const leftOut = err.detail?.leftOut;
  if (Array.isArray(leftOut) && leftOut.length > 0) {
    return { headline: leftOutText(leftOut.map(String)) ?? err.message, body: 'Nothing on this computer changed.', tone: 'warning', stays: true };
  }
  switch (err.code) {
    case 'AUTH_REQUIRED':
      return {
        headline: 'Your session expired',
        body: 'Sign in again to continue.',
        cta: { label: 'Sign in', action: 'reauth' },
        tone: 'warning',
      };
    case 'SUBSCRIPTION_REQUIRED':
      return {
        headline: managedService
          ? 'Endstate Cloud needs an active subscription'
          : selfHostedService
            ? 'Your self-hosted backup service rejected this request'
            : 'Your backup service rejected this request',
        body: managedService
          ? 'Subscribe to push and restore your backups.'
          : 'Check the service configuration and access policy, then try again.',
        cta: managedService
          ? { label: 'Manage subscription', action: 'manage-billing' }
          : { label: 'Try again', action: 'retry' },
        tone: 'warning',
      };
    case 'NOT_FOUND':
      return {
        headline: "We couldn't find that backup",
        body: "It may have been deleted. Refresh to see what's still available.",
        cta: { label: 'OK', action: 'dismiss' },
        tone: 'warning',
      };
    case 'PERMISSION_DENIED':
      return {
        headline: "You don't have access to that backup",
        body: 'Sign in with the account that created it.',
        cta: { label: 'Sign in', action: 'reauth' },
        tone: 'error',
      };
    case 'RATE_LIMITED':
      return {
        headline: `${serviceName} is busy right now`,
        body: 'Wait a moment, then try again.',
        cta: { label: 'Try again', action: 'retry' },
        tone: 'warning',
      };
    case 'BACKEND_ERROR':
      return {
        headline: `${serviceName} ran into a problem`,
        body: 'Try again in a few moments.',
        cta: { label: 'Try again', action: 'retry' },
        tone: 'error',
      };
    case 'BACKEND_UNREACHABLE':
      return {
        headline: `Can't reach ${serviceName}`,
        body: 'Check your internet connection, then try again.',
        cta: { label: 'Try again', action: 'retry' },
        tone: 'error',
      };
    case 'BACKEND_INCOMPATIBLE':
      return {
        headline: `Your app version isn't compatible with ${serviceName}`,
        body: 'Update Endstate to the latest version.',
        tone: 'error',
      };
    case 'INTERNAL_ERROR':
      return {
        headline: 'Something went wrong',
        body: 'Try again in a moment.',
        cta: { label: 'Try again', action: 'retry' },
        tone: 'error',
      };
    case 'SCHEMA_INCOMPATIBLE':
      return {
        headline: 'This backup was made with a different app version',
        body: 'Update Endstate to restore it.',
        tone: 'error',
      };
    case 'STORAGE_QUOTA_EXCEEDED':
      return {
        headline: "You've hit your backup storage limit",
        body: 'Delete older versions to free up space.',
        cta: { label: 'OK', action: 'dismiss' },
        tone: 'warning',
      };
    case 'CLAIM_TOKEN_INVALID':
      return {
        headline: "That claim code isn't valid",
        body: 'Double-check the code from your purchase email.',
        tone: 'error',
      };
    case 'CLAIM_TOKEN_EXPIRED':
      return {
        headline: 'This claim link has expired',
        body: managedService
          ? 'Email founder@substratesystems.io to request a fresh link.'
          : selfHostedService
            ? 'Ask the service administrator for a fresh link.'
            : 'Ask your backup service administrator for a fresh link.',
        tone: 'error',
      };
    case 'CLAIM_TOKEN_CONSUMED':
      return {
        headline: 'This claim code has already been used',
        tone: 'warning',
      };
    case 'KDF_TOO_WEAK':
      return {
        headline: "That password isn't strong enough",
        body: 'Use at least 12 characters.',
        tone: 'error',
      };
    case 'RESTORE_FAILED':
      return {
        headline: "Restore couldn't complete",
        body: 'Try again — if the problem keeps happening, contact support.',
        cta: { label: 'Try again', action: 'retry' },
        tone: 'error',
      };
    case 'VERIFY_FAILED':
      return {
        headline: 'Backup integrity check failed',
        body: 'The downloaded data may be corrupted. Try restoring again.',
        cta: { label: 'Try again', action: 'retry' },
        tone: 'error',
      };
    default: {
      return {
        headline: err.message || 'Something went wrong',
        body: adviceText(err.remediation),
        tone: 'error',
      };
    }
  }
}
