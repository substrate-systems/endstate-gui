/**
 * Sign-up form for hosted backup.
 *
 * Two branches:
 *   - Default: collect email + passphrase + confirm, call `backupSignup`.
 *   - Claim mode (opt-in via text link): hide email, surface a 43-char
 *     claim-code paste field, call `backupClaim` instead. Substrate already
 *     has the email from Paddle; surfacing an editable email here would
 *     invite mismatches with the pre-account on record.
 *
 * Both branches kick the engine off and on success funnel through
 * `onSignedUp(BackupSignupData)` so the parent opens the recovery-key dialog
 * (load-bearing per contract §1).
 */

import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { backupSignup, backupClaim, BackupCommandError } from '@/lib/backup-bridge';
import type { BackupSignupData } from '@/types';
import type { AppSettings } from '@/settings';
import { invoke } from '@/lib/tauri-bridge';
import { showKeyFile } from './key-file';
import { friendlyAuthError, type FriendlyAuthError } from './auth-errors';
import { Field, FORM, OtherWay, Problem, QuietWay, SubmitButton } from './form-parts';
import type { AuthTab } from './use-auth-state';
import { joinLocalPath } from '@/lib/local-path';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CLAIM_CODE_REGEX = /^[A-Za-z0-9_-]{43}$/;
const CLAIM_DEEPLINK_PREFIX = 'endstate://claim?token=';
const MIN_PASSPHRASE_LENGTH = 12;

export interface SignUpFormProps {
  settings: AppSettings;
  onSignedUp: (data: BackupSignupData) => void;
  /** True at the press that makes the account, and false when none was made. After a success `onSignedUp` says so. */
  onMaking?: (making: boolean, /** The file with a key that the error names. */ keyFile?: string) => void;
  onSwitchTab: (tab: AuthTab) => void;
  initialClaimMode?: boolean;
  initialClaimToken?: string;
  claimMode?: boolean;
  claimToken?: string;
  claimTokenPrefilled?: boolean;
  onClaimModeChange?: (claimMode: boolean) => void;
  onClaimTokenChange?: (token: string) => void;
}

/**
 * Normalise raw paste input to a candidate claim token. Trims whitespace,
 * then strips the `endstate://claim?token=` deep-link prefix if present so
 * users can paste either the bare code or the full link from their email.
 * Exported so the regex/prefix contract is unit-testable in isolation.
 */
export function normalizeClaimCode(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.startsWith(CLAIM_DEEPLINK_PREFIX)
    ? trimmed.slice(CLAIM_DEEPLINK_PREFIX.length)
    : trimmed;
}

/** Build a fresh temp path for the engine to write the recovery mnemonic to. */
async function buildRecoveryTempPath(): Promise<string> {
  const cacheDir = await invoke<string>('get_capture_cache_directory');
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // Reuse the capture cache dir: it is in the user's cache folder on Linux and macOS and in
  // the local data folder on Windows, and its files are removed on app start. Recovery
  // files stay there until the person has saved the key twice: one can hold the only key of an account.
  return joinLocalPath(cacheDir, `recovery-${stamp}.txt`);
}

export function SignUpForm({
  settings,
  onSignedUp,
  onMaking,
  onSwitchTab,
  initialClaimMode = false,
  initialClaimToken = '',
  claimMode: controlledClaimMode,
  claimToken: controlledClaimToken,
  claimTokenPrefilled,
  onClaimModeChange,
  onClaimTokenChange,
}: SignUpFormProps) {
  const [localClaimMode, setLocalClaimMode] = useState(initialClaimMode);
  const [email, setEmail] = useState('');
  const [claimCode, setClaimCode] = useState(initialClaimToken);
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<FriendlyAuthError | null>(null);

  const claimMode = controlledClaimMode ?? localClaimMode;
  const effectiveClaimCode = controlledClaimToken ?? claimCode;
  const showPrefilledClaim = claimTokenPrefilled ?? initialClaimToken.length > 0;
  const normalizedClaim = normalizeClaimCode(effectiveClaimCode);
  const emailValid = EMAIL_REGEX.test(email.trim());
  const claimValid = CLAIM_CODE_REGEX.test(normalizedClaim);
  const passphraseLongEnough = passphrase.length >= MIN_PASSPHRASE_LENGTH;
  const passphrasesMatch = passphrase.length > 0 && passphrase === confirm;
  const identityValid = claimMode ? claimValid : emailValid;
  const canSubmit = identityValid && passphraseLongEnough && passphrasesMatch && !busy;

  // Inline validation messages — only shown after the user has typed
  let inlineError: string | null = null;
  if (claimMode && effectiveClaimCode.length > 0 && !claimValid)
    inlineError = 'This is not a whole purchase code yet';
  else if (!claimMode && email.length > 0 && !emailValid)
    inlineError = 'This is not an email address yet';
  else if (passphrase.length > 0 && !passphraseLongEnough)
    inlineError = `The password needs at least ${MIN_PASSPHRASE_LENGTH} characters`;
  else if (confirm.length > 0 && !passphrasesMatch)
    inlineError = 'The two passwords are not the same';

  const toggleClaimMode = (next: boolean) => {
    setLocalClaimMode(next);
    setAuthError(null);
    onClaimModeChange?.(next);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setAuthError(null);
    onMaking?.(true);
    try {
      const saveRecoveryTo = await buildRecoveryTempPath();
      const data = claimMode
        ? await backupClaim(settings, {
            token: normalizedClaim,
            passphrase,
            saveRecoveryTo,
          })
        : await backupSignup(settings, {
            email: email.trim(),
            passphrase,
            saveRecoveryTo,
          });
      onSignedUp(data);
    } catch (err) {
      // The error can name the file with the only key of an account. A purchase link must not take that message away.
      const keyFile = err instanceof BackupCommandError && err.detail?.recoveryKeySavedTo;
      onMaking?.(false, typeof keyFile === 'string' && keyFile ? keyFile : undefined);
      if (err instanceof BackupCommandError) {
        setAuthError(friendlyAuthError(err));
      } else {
        setAuthError({ message: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={FORM} aria-label={claimMode ? 'Finish your account' : 'Make an account'}>
      {!claimMode ? (
        <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      ) : showPrefilledClaim ? (
        <p className="text-[14px] leading-snug">Your purchase link is ready. The account gets the email address of your purchase</p>
      ) : (
        <Field
          label="Purchase code" note="From the email of Endstate. The account gets the email address of your purchase"
          type="text" autoComplete="off" spellCheck={false} value={effectiveClaimCode} required
          onChange={(e) => { setClaimCode(e.target.value); onClaimTokenChange?.(e.target.value); }}
        />
      )}
      <Field label="Password" note={`At least ${MIN_PASSPHRASE_LENGTH} characters`} type="password" autoComplete="new-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} required />
      <Field label="Password again" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      {(inlineError || authError) && (
        <Problem text={(authError?.message ?? inlineError)!} more={authError?.remediation} data-testid="sign-up-error">
          {authError?.keyFile && (
            <Button type="button" variant="link" size="inline" onClick={() => showKeyFile(authError.keyFile!)} className="mr-4 mt-1 text-foreground">Show the file</Button>
          )}
          {authError?.cta && (
            <Button type="button" variant="link" size="inline" onClick={() => onSwitchTab(authError.cta!.tab)} className="mt-1 text-foreground">{authError.cta.label}</Button>
          )}
        </Problem>
      )}
      <SubmitButton working={busy} disabled={!canSubmit}>{claimMode ? 'Finish your account' : 'Make an account'}</SubmitButton>
      <OtherWay disabled={busy} onClick={() => onSwitchTab('sign-in')}>I have an account</OtherWay>
      <QuietWay disabled={busy} onClick={() => toggleClaimMode(!claimMode)}>{claimMode ? 'I have no purchase code' : 'I have a purchase code'}</QuietWay>
    </form>
  );
}
