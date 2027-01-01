/**
 * Friendly headline / remediation / CTA mapping for hosted-backup auth errors.
 *
 * The engine's error envelope is precise but speaks the CLI's language — its
 * `remediation` field often suggests "Run `endstate backup login` and retry",
 * which is useless inside the GUI. This module maps the well-known codes to
 * GUI-appropriate copy and offers a contextual switch-tab CTA where there's
 * an obvious next step (NOT_FOUND → create account, AUTH_REQUIRED → reset).
 *
 * Unknown codes fall through to the engine's `message`; the engine's
 * `remediation` is suppressed only when it's CLI-flavoured.
 */
import type { BackupCommandError } from '@/lib/backup-bridge';
import { adviceText } from '@/lib/setup-text';
import { keyFileName } from './key-file';

export type AuthErrorCta = {
  label: string;
  tab: 'sign-in' | 'sign-up' | 'recover';
};

export interface FriendlyAuthError {
  message: string;
  remediation?: string;
  cta?: AuthErrorCta;
  /** The file with the key that the text names. A button shows it. */
  keyFile?: string;
}

type AuthError = BackupCommandError | { code?: string; message: string; remediation?: string; detail?: Record<string, unknown> };

/**
 * A sign-up can fail after the server made the account, or without an answer from it. The engine then keeps the file with
 * the recovery key of that attempt and names it. It can be the only one that the account ever has.
 */
export function friendlyAuthError(err: AuthError): FriendlyAuthError {
  const friendly = messageFor(err);
  const file = err.detail?.recoveryKeySavedTo;
  if (typeof file !== 'string' || !file) return friendly;
  const where = `in the file ${keyFileName(file)}, in Endstate’s own folder on this computer`;
  return {
    message: friendly.message,
    keyFile: file,
    remediation: err.detail?.accountMade === true
      ? `Your account was created. Its only recovery key is ${where}. Copy that file to a safe place, then sign in.`
      : `Your account may have been created. Then its only recovery key is ${where}. Copy that file to a safe place. Delete it only when no account was created.`,
    cta: { label: 'Sign in', tab: 'sign-in' },
  };
}

function messageFor(err: AuthError): FriendlyAuthError {
  switch (err.code) {
    case 'NOT_FOUND':
      return {
        message: "We don't recognize that email.",
        remediation: 'Double-check it, or create a new account.',
        cta: { label: 'Make an account', tab: 'sign-up' },
      };
    case 'AUTH_REQUIRED':
      return {
        message: "Email or password doesn't match.",
        remediation: 'Try again — or reset your password if you forgot it.',
        cta: { label: 'Choose a new password', tab: 'recover' },
      };
    case 'EMAIL_EXISTS':
    case 'EMAIL_TAKEN':
    case 'ALREADY_EXISTS':
      return {
        message: 'An account with this email already exists.',
        remediation: 'Sign in instead, or use a different email.',
        cta: { label: 'Sign in', tab: 'sign-in' },
      };
    case 'INVALID_RECOVERY_KEY':
    case 'RECOVERY_FAILED':
      return {
        message: "That recovery key doesn't match.",
        remediation:
          'Check for typos. The 24 words must be from the BIP39 list, in order.',
      };
    case 'CLAIM_TOKEN_INVALID':
      return {
        message: "That purchase code doesn't match any active purchase.",
        remediation:
          'Double-check the code from your purchase email. It expires after 30 days.',
      };
    case 'CLAIM_TOKEN_EXPIRED':
      return {
        message: 'This purchase code has expired.',
        remediation: 'Email founder@substratesystems.io to request a new one.',
      };
    case 'CLAIM_TOKEN_CONSUMED':
      return {
        message: 'This purchase code has already been used to make an account.',
        cta: { label: 'Sign in', tab: 'sign-in' },
      };
    case 'KDF_TOO_WEAK':
      return {
        message: "Your password isn't strong enough.",
        remediation: 'Use at least 12 characters.',
      };
    case 'RATE_LIMITED':
      return {
        message: 'Too many attempts.',
        remediation: 'Wait a few minutes, then try again.',
      };
    default: {
      return {
        message: err.message,
        remediation: adviceText(err.remediation),
      };
    }
  }
}
