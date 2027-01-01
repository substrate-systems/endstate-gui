/**
 * Endstate Cloud in the box "Your saves": one row for each thing that a person can do about it. The saves there, with
 * their older versions, have a page of their own.
 */

import { useCallback, useState } from 'react';
import { useToast } from '@/components/ui/toast';
import { AccountDeleteModal } from '@/components/app/account/account-delete-modal';
import { accountDelete, backupBrowserSession, backupLogout, BackupCommandError } from '@/lib/backup-bridge';
import { friendlyBackupError } from '@/lib/backup-errors';
import { formatBytes } from '@/lib/format-bytes';
import { quotaTone } from '@/lib/quota-tone';
import { openExternal } from '@/lib/tauri-bridge';
import type { AppSettings } from '@/settings';
import type { BackupStatusData, SubscriptionStatus } from '@/types';
import { RowButton, SettingRow, SwitchRow } from './setting-rows';

type ProviderKind = 'endstate-cloud' | 'self-hosted' | 'unknown';

const PLACE: Record<ProviderKind, string> = { 'endstate-cloud': 'Endstate Cloud', 'self-hosted': 'Self-hosted backup', unknown: 'Backup service' };
/** The same inside a sentence. */
const THE_PLACE: Record<ProviderKind, string> = { 'endstate-cloud': 'Endstate Cloud', 'self-hosted': 'your self-hosted backup', unknown: 'your backup service' };

const PLAN: Record<SubscriptionStatus, { says: string; warns?: boolean }> = {
  none: { says: 'You have no plan' },
  active: { says: 'Active' },
  grace: { says: 'The last payment failed', warns: true },
  cancelled: { says: 'Cancelled', warns: true },
};

export interface CloudRowsProps {
  settings: AppSettings;
  providerKind: ProviderKind;
  /** Whether a person is signed in, or that nobody could find out yet. */
  session: 'checking' | 'signed-out' | 'signed-in';
  status: BackupStatusData | null;
  /** Set when the check of the session failed. */
  onCheckAgain?: () => void;
  onSignIn: () => void;
  onUseCode: () => void;
  onSeeSaves: () => void;
  /** The engine can copy only what changed, so a copy after each save is possible. */
  canCopy: boolean;
  /** Each save is copied there by itself. */
  copies: boolean;
  onCopies: (on: boolean) => void;
  onSignedOut: () => void;
  onDeleted: () => void;
  /** The session ended while the person pressed something. */
  onAuthLost?: () => void;
}

export function CloudRows({ settings, providerKind, session, status, onCheckAgain, onSignIn, onUseCode, onSeeSaves, canCopy, copies, onCopies, onSignedOut, onDeleted, onAuthLost }: CloudRowsProps) {
  const { showToast } = useToast();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [asksDelete, setAsksDelete] = useState(false);
  const isManaged = providerKind === 'endstate-cloud';
  const name = PLACE[providerKind];

  // The engine gives a key for one minute, and the page of the account opens with it in the browser.
  const openAccount = useCallback(async () => {
    if (isOpening) return;
    setIsOpening(true);
    try {
      const { sessionToken, accountUrl } = await backupBrowserSession(settings);
      const url = new URL(accountUrl);
      url.searchParams.set('session', sessionToken);
      await openExternal(url.toString());
    } catch (err) {
      if (err instanceof BackupCommandError && err.code === 'AUTH_REQUIRED') { onAuthLost?.(); return; }
      if (err instanceof BackupCommandError) {
        const { headline, tone } = friendlyBackupError(err, { providerKind });
        showToast(headline, tone);
      } else showToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setIsOpening(false);
    }
  }, [settings, isOpening, onAuthLost, showToast, providerKind]);

  const signOut = useCallback(async () => {
    setIsSigningOut(true);
    try {
      await backupLogout(settings);
      showToast('Signed out.', 'info');
      onSignedOut();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setIsSigningOut(false);
    }
  }, [settings, showToast, onSignedOut]);

  const deleteAccount = useCallback(async () => {
    try {
      await accountDelete(settings);
      showToast('Account deleted.', 'info');
      onDeleted();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  }, [settings, showToast, onDeleted]);

  if (session === 'checking') {
    return (
      <SettingRow title={name} says={onCheckAgain ? 'Endstate could not find out whether you are signed in' : 'Finding out whether you are signed in'} warns={!!onCheckAgain}>
        {onCheckAgain && <RowButton onClick={onCheckAgain}>Try again</RowButton>}
      </SettingRow>
    );
  }
  if (session === 'signed-out' || !status) {
    return (
      <>
        <SettingRow title={name} says="You are not signed in"><RowButton onClick={onSignIn}>Sign in</RowButton></SettingRow>
        {isManaged && <SettingRow title="A purchase code" says="It is in the email from Endstate"><RowButton onClick={onUseCode}>Use it</RowButton></SettingRow>}
      </>
    );
  }

  const plan = status.subscriptionStatus ?? 'none';
  const total = status.quotaTotalBytes ?? 0;
  const used = Math.max(0, status.quotaUsedBytes ?? 0);
  return (
    <>
      <SettingRow title={name} says={status.email ? `Signed in as ${status.email}` : 'Signed in'}>
        <RowButton working={isSigningOut} onClick={() => void signOut()}>Sign out</RowButton>
      </SettingRow>
      {canCopy && <SwitchRow title={`Copy each save to ${THE_PLACE[providerKind]}`} says={providerKind === 'self-hosted' || plan === 'active' ? 'Only when something changed' : 'Not without an active plan'} on={copies} onChange={onCopies} />}
      <SettingRow title={`What is in ${THE_PLACE[providerKind]}`} says={total > 0 ? `${formatBytes(used)} of ${formatBytes(total)} used` : 'Your saves, and their older versions'} warns={total > 0 && quotaTone(used, total).tone === 'danger'}>
        <RowButton onClick={onSeeSaves}>See your saves</RowButton>
      </SettingRow>
      {isManaged && (
        <SettingRow title="Your plan" {...PLAN[plan]}>
          <RowButton working={isOpening} onClick={() => void openAccount()} data-testid="account-manage-subscription">Manage it</RowButton>
        </SettingRow>
      )}
      <SettingRow title="Your account" says="Deleting it also deletes your saves there">
        <RowButton aria-haspopup="dialog" onClick={() => setAsksDelete(true)}>Delete it</RowButton>
      </SettingRow>
      <AccountDeleteModal open={asksDelete} onOpenChange={setAsksDelete} expectedEmail={status.email ?? ''} onConfirm={deleteAccount} />
    </>
  );
}
