/**
 * The question before the account is deleted. The person types the email of the account first: that is friction of this
 * app alone, because the engine takes no email for it. While it deletes, nothing closes the question.
 */

import { useState } from 'react';
import { Field } from '@/components/app/auth/form-parts';
import { GoButton, SideButton } from '@/components/app/board/parts';
import { Question } from '@/components/app/board/question';
import { WorkRing } from '@/components/app/board/work-ring';

export interface AccountDeleteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The signed-in user's email — typed value must match exactly to enable. */
  expectedEmail: string;
  /** Resolves once `accountDelete()` returns. */
  onConfirm: () => Promise<void>;
}

export function AccountDeleteModal({ open, onOpenChange, expectedEmail, onConfirm }: AccountDeleteModalProps) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = typed.trim() === expectedEmail.trim() && expectedEmail.length > 0;

  const close = () => {
    if (busy) return;
    onOpenChange(false);
    setTyped('');
  };
  const confirm = async () => {
    if (!matches || busy) return;
    setBusy(true);
    try {
      await onConfirm();
      onOpenChange(false);
      setTyped('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Question
      open={open} onClose={close} className="tone-history" title="Delete your account?"
      text="Your account, your subscription and all your saves there are deleted. This cannot be undone. The saves on this computer stay."
    >
      <div className="mb-3 w-full text-left">
        <Field label={`Type ${expectedEmail} to go on`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} data-testid="account-delete-email-input" />
      </div>
      <GoButton onClick={close} disabled={busy} className="bg-foreground text-background hover:bg-foreground/90">Keep it</GoButton>
      <SideButton onClick={() => void confirm()} disabled={!matches || busy} aria-busy={busy || undefined} className="gap-2" data-testid="account-delete-confirm">
        {busy && <WorkRing className="h-4 w-4" />}
        Delete it
      </SideButton>
    </Question>
  );
}
