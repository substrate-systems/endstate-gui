/**
 * Hosted-backup auth pane.
 *
 * One form at a time, in the middle of the page: signing in comes first, and
 * its buttons lead to making an account and to a new password. Each of those
 * leads back.
 */

import { useState, useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useAuthState, AuthTab } from './use-auth-state';
import { SignInForm } from './sign-in-form';
import { SignUpForm } from './sign-up-form';
import { RecoverForm } from './recover-form';
import { FormPage, SIGN_IN } from './form-parts';
import { RecoveryKeyDialog } from './recovery-key-dialog';
import type { BackupLoginData, BackupSignupData, BackupRecoverData } from '@/types';
import type { AppSettings } from '@/settings';
import { holdPage } from '@/lib/page-hold';

export interface AuthPaneProps {
  settings: AppSettings;
  /** Engine-owned provider identity; only the managed service uses its name. */
  providerKind?: 'endstate-cloud' | 'self-hosted' | 'unknown';
  /** Initial view: 'sign-in' (default), 'sign-up', or 'recover'. The
   *  signed-out Backup pane sets this to 'sign-up' when the user clicks
   *  "Create account" so they don't have to switch tabs after arriving. */
  initialTab?: AuthTab;
  /** Starts the sign-up form in the purchase-claim branch even when the token
   * is empty (the manual fallback). */
  initialClaimMode?: boolean;
  /** Valid claim token held in React memory for a native deep-link launch. */
  initialClaimToken?: string;
  /** True from the press that makes an account until its recovery key is kept, or until it is known that there is no
   *  account. Nothing may take this page away in that time, also no purchase link: only this page gets to see the key. */
  onRecoveryPendingChange?: (pending: boolean) => void;
  /** A file with a recovery key that nobody kept yet stays on the computer, after a sign-up that failed too. */
  onKeyLeft?: (file: string) => void;
  /** Called when the user has been authenticated (sign-in, signed-up + saved
   *  recovery key, or recovered via mnemonic). The handler should fetch
   *  `backupStatus` and route to the backup pane. */
  onAuthenticated: (
    result:
      | { kind: 'signed-in'; data: BackupLoginData }
      | { kind: 'signed-up'; data: BackupSignupData }
      | { kind: 'recovered'; data: BackupRecoverData },
  ) => void | Promise<void>;
  /** Below the form, for example a way to a service of one's own. */
  children?: ReactNode;
}

export function AuthPane({
  settings,
  providerKind = 'endstate-cloud',
  initialTab = 'sign-in',
  initialClaimMode = false,
  initialClaimToken = '',
  onRecoveryPendingChange,
  onKeyLeft,
  onAuthenticated,
  children,
}: AuthPaneProps) {
  const allowAccountCreation = providerKind === 'endstate-cloud';
  const { activeTab, setActiveTab } = useAuthState(
    allowAccountCreation && initialClaimMode ? 'sign-up' :
      allowAccountCreation ? initialTab : 'sign-in',
  );
  const [claimState, setClaimState] = useState({
    mode: allowAccountCreation && initialClaimMode,
    token: allowAccountCreation ? initialClaimToken : '',
    prefilled: allowAccountCreation && initialClaimMode && initialClaimToken.length > 0,
  });
  const [pendingSignup, setPendingSignup] = useState<BackupSignupData | null>(null);
  const [making, setMaking] = useState(false);
  useLayoutEffect(() => (making ? holdPage('account') : undefined), [making]);

  const handleSwitchTab = useCallback((tab: AuthTab) => {
    if (!allowAccountCreation && tab === 'sign-up') return;
    if (tab !== 'sign-up') {
      setClaimState({ mode: false, token: '', prefilled: false });
    }
    setActiveTab(tab);
  }, [allowAccountCreation, setActiveTab]);

  const handleClaimModeChange = useCallback((mode: boolean) => {
    setClaimState((current) => ({
      mode,
      token: mode ? current.token : '',
      prefilled: mode ? current.prefilled : false,
    }));
  }, []);

  const handleClaimTokenChange = useCallback((token: string) => {
    setClaimState((current) => ({ ...current, token, prefilled: false }));
  }, []);

  const handleSignedIn = useCallback(
    (data: BackupLoginData) => onAuthenticated({ kind: 'signed-in', data }),
    [onAuthenticated],
  );
  const handleMaking = useCallback((isMaking: boolean, keyFile?: string) => {
    setMaking(isMaking);
    onRecoveryPendingChange?.(isMaking || !!keyFile);
    if (keyFile) onKeyLeft?.(keyFile);
  }, [onRecoveryPendingChange, onKeyLeft]);
  // With the page goes what it waited for, so that a purchase link opens again.
  const pendingChange = useRef(onRecoveryPendingChange);
  pendingChange.current = onRecoveryPendingChange;
  useEffect(() => () => pendingChange.current?.(false), []);
  const handleSignedUp = useCallback((data: BackupSignupData) => {
    setMaking(false);
    setPendingSignup(data);
    onRecoveryPendingChange?.(true);
  }, [onRecoveryPendingChange]);
  const handleRecovered = useCallback(
    (data: BackupRecoverData) => onAuthenticated({ kind: 'recovered', data }),
    [onAuthenticated],
  );
  const handleRecoveryDialogContinue = useCallback(async (isFileLeft: boolean) => {
    if (!pendingSignup) return;
    const data = pendingSignup;
    if (isFileLeft) onKeyLeft?.(data.recoveryKeySavedTo);
    await onAuthenticated({ kind: 'signed-up', data });
    setPendingSignup(null);
    onRecoveryPendingChange?.(false);
  }, [pendingSignup, onAuthenticated, onRecoveryPendingChange, onKeyLeft]);

  const [title, sub] = activeTab === 'sign-in' ? [SIGN_IN[providerKind], 'Your saves are there on any computer where you sign in']
    : activeTab === 'recover' ? ['Choose a new password', 'For this you need the 24 words of your recovery key']
      : claimState.mode ? ['Finish your account', 'Choose a password. You get a recovery key next'] : ['Make an account', 'You get a recovery key next'];

  return (
    <>
      <FormPage step={title} title={title} sub={sub}>
        {activeTab === 'sign-in' && <SignInForm settings={settings} onSignedIn={handleSignedIn} onSwitchTab={handleSwitchTab} allowAccountCreation={allowAccountCreation} />}
        {activeTab === 'sign-up' && (
          <SignUpForm
            settings={settings}
            onMaking={handleMaking}
            onSignedUp={handleSignedUp}
            onSwitchTab={handleSwitchTab}
            initialClaimMode={initialClaimMode}
            initialClaimToken={initialClaimToken}
            claimMode={claimState.mode}
            claimToken={claimState.token}
            claimTokenPrefilled={claimState.prefilled}
            onClaimModeChange={handleClaimModeChange}
            onClaimTokenChange={handleClaimTokenChange}
          />
        )}
        {activeTab === 'recover' && <RecoverForm settings={settings} onRecovered={handleRecovered} onSwitchTab={handleSwitchTab} />}
        {children}
      </FormPage>
      {pendingSignup && (
        <RecoveryKeyDialog open accountMade recoveryKeySavedTo={pendingSignup.recoveryKeySavedTo} email={pendingSignup.email} onContinue={handleRecoveryDialogContinue} />
      )}
    </>
  );
}
