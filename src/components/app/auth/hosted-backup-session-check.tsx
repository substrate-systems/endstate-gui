import type { ReactNode } from 'react';
import { FactLine } from '@/components/app/board/fact-line';
import { FormPage, SIGN_IN } from './form-parts';

interface HostedBackupSessionCheckProps {
  providerKind?: keyof typeof SIGN_IN;
  failed: boolean;
  busy: boolean;
  onRetry: () => void;
  /** Below it, as below the form. */
  children?: ReactNode;
}

/** Stands in the place of the form until the engine has said whether a person is signed in. It claims neither. */
export function HostedBackupSessionCheck({ providerKind = 'endstate-cloud', failed, busy, onRetry, children }: HostedBackupSessionCheckProps) {
  return (
    <FormPage
      step="session" title={SIGN_IN[providerKind]}
      sub={failed && !busy
        ? <span role="alert"><FactLine warns text="Endstate could not find out whether you are signed in" act={{ label: 'Try again', onPress: onRetry }} /></span>
        : 'Finding out whether you are signed in'}
    >
      {children}
    </FormPage>
  );
}
