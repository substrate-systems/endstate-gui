/**
 * Forgot-passphrase recovery form.
 *
 * Accepts email + 24-word recovery mnemonic + new passphrase + confirmation,
 * then calls `backupRecover` (mnemonic + new passphrase via stdin per the
 * engine's two-line stdin protocol).
 *
 * Client-side validation is intentionally minimal:
 * - Email format
 * - Mnemonic word count (exactly 24, whitespace-separated)
 * - Passphrase length and confirmation match
 *
 * Anything else (BIP39 wordlist membership, recovery-key proof) is the
 * engine's job — letting the server reject lets us avoid shipping the BIP39
 * wordlist on the GUI side.
 */

import { FormEvent, useState } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { backupRecover, BackupCommandError } from '@/lib/backup-bridge';
import { adviceText } from '@/lib/setup-text';
import type { BackupRecoverData } from '@/types';
import type { AppSettings } from '@/settings';
import { cn } from '@/lib/utils';
import { Field, FIELD, FORM, Labelled, OtherWay, Problem, SubmitButton } from './form-parts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSPHRASE_LENGTH = 12;
const MNEMONIC_WORD_COUNT = 24;

export interface RecoverFormProps {
  settings: AppSettings;
  onRecovered: (data: BackupRecoverData) => void;
  onSwitchTab: (tab: 'sign-in') => void;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter((w) => w.length > 0).length;
}

export function RecoverForm({ settings, onRecovered, onSwitchTab }: RecoverFormProps) {
  const [email, setEmail] = useState('');
  const [mnemonic, setMnemonic] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorRemediation, setErrorRemediation] = useState<string | null>(null);

  const emailValid = EMAIL_REGEX.test(email.trim());
  const wordCount = countWords(mnemonic);
  const mnemonicValid = wordCount === MNEMONIC_WORD_COUNT;
  const passphraseLongEnough = newPassphrase.length >= MIN_PASSPHRASE_LENGTH;
  const passphrasesMatch = newPassphrase.length > 0 && newPassphrase === confirm;
  const canSubmit =
    emailValid && mnemonicValid && passphraseLongEnough && passphrasesMatch && !busy;

  let inlineError: string | null = null;
  if (email.length > 0 && !emailValid) inlineError = 'This is not an email address yet';
  else if (mnemonic.length > 0 && !mnemonicValid)
    inlineError = `The recovery key has ${MNEMONIC_WORD_COUNT} words, and here are ${wordCount}`;
  else if (newPassphrase.length > 0 && !passphraseLongEnough)
    inlineError = `The new password needs at least ${MIN_PASSPHRASE_LENGTH} characters`;
  else if (confirm.length > 0 && !passphrasesMatch)
    inlineError = 'The two passwords are not the same';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setErrorMessage(null);
    setErrorRemediation(null);
    try {
      // Normalize whitespace inside the mnemonic to single spaces.
      const normalizedMnemonic = mnemonic.trim().split(/\s+/).join(' ');
      const data = await backupRecover(settings, {
        email: email.trim(),
        mnemonic: normalizedMnemonic,
        newPassphrase,
      });
      onRecovered(data);
    } catch (err) {
      if (err instanceof BackupCommandError) {
        setErrorMessage(err.message);
        setErrorRemediation(adviceText(err.remediation) ?? null);
      } else {
        setErrorMessage(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={FORM} aria-label="Choose a new password">
      <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <Labelled label="Recovery key" note={`${wordCount} of ${MNEMONIC_WORD_COUNT} words`}>
        {(id, noteId) => <Textarea id={id} aria-describedby={noteId} value={mnemonic} onChange={(e) => setMnemonic(e.target.value)} rows={3} required className={cn(FIELD, 'py-2.5')} />}
      </Labelled>
      <Field label="New password" note={`At least ${MIN_PASSPHRASE_LENGTH} characters`} type="password" autoComplete="new-password" value={newPassphrase} onChange={(e) => setNewPassphrase(e.target.value)} required />
      <Field label="New password again" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      {(inlineError || errorMessage) && <Problem text={(errorMessage ?? inlineError)!} more={errorRemediation} />}
      <SubmitButton working={busy} disabled={!canSubmit}>Save the new password</SubmitButton>
      <OtherWay onClick={() => onSwitchTab('sign-in')}>Back to sign in</OtherWay>
    </form>
  );
}
