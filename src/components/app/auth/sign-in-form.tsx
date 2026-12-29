/**
 * Sign-in form for hosted backup.
 *
 * Calls `backupLogin` (passphrase via stdin) and on success invokes
 * `onSignedIn(data)` so the parent pane can route to the backup pane.
 */

import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { backupLogin, BackupCommandError } from '@/lib/backup-bridge';
import type { BackupLoginData } from '@/types';
import type { AppSettings } from '@/settings';
import { friendlyAuthError, type FriendlyAuthError } from './auth-errors';
import { Field, FORM, OtherWay, Problem, QuietWay, SubmitButton } from './form-parts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SignInFormProps {
  settings: AppSettings;
  onSignedIn: (data: BackupLoginData) => void;
  onSwitchTab: (tab: 'sign-up' | 'recover') => void;
  /**
   * When set, the email field is pre-filled with this value and rendered
   * read-only, and the switch-tab footer (create account / forgot password)
   * is hidden. Used by the re-auth dialog to lock identity to the previously
   * signed-in user.
   */
  lockedEmail?: string;
  /** Self-hosted services own their account lifecycle, so this client must not
   * advertise the managed sign-up or purchase-code flow. */
  allowAccountCreation?: boolean;
}

export function SignInForm({
  settings,
  onSignedIn,
  onSwitchTab,
  lockedEmail,
  allowAccountCreation = true,
}: SignInFormProps) {
  const [email, setEmail] = useState(lockedEmail ?? '');
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<FriendlyAuthError | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    // An account from before can have a password of any length.
    const missing = !EMAIL_REGEX.test(email.trim()) ? 'email' : passphrase.length === 0 ? 'password' : null;
    if (missing) {
      setAuthError({ message: missing === 'email' ? 'Enter your email address' : 'Enter your password' });
      e.currentTarget.querySelector<HTMLInputElement>(`input[type=${missing}]`)?.focus();
      return;
    }
    setBusy(true);
    setAuthError(null);
    try {
      const data = await backupLogin(settings, { email: email.trim(), passphrase });
      onSignedIn(data);
    } catch (err) {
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
    <form onSubmit={handleSubmit} noValidate className={FORM} aria-label="Sign in">
      <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required readOnly={lockedEmail != null} disabled={lockedEmail != null} />
      <Field label="Password" type="password" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} required />
      {authError && (
        <Problem text={authError.message} more={authError.remediation} data-testid="sign-in-error">
          {authError.cta && authError.cta.tab !== 'sign-in' && (allowAccountCreation || authError.cta.tab !== 'sign-up') && (
            <Button type="button" variant="link" size="inline" onClick={() => onSwitchTab(authError.cta!.tab as 'sign-up' | 'recover')} className="mt-1 text-foreground">
              {authError.cta.label}
            </Button>
          )}
        </Problem>
      )}
      <SubmitButton working={busy}>Sign in</SubmitButton>
      {lockedEmail == null && (
        <>
          {allowAccountCreation && <OtherWay onClick={() => onSwitchTab('sign-up')}>Make an account</OtherWay>}
          <QuietWay onClick={() => onSwitchTab('recover')}>I forgot my password</QuietWay>
        </>
      )}
    </form>
  );
}
