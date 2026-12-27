/**
 * Push progress dialog.
 *
 * Subscribes to `backup-chunk` streaming events while `endstate backup push`
 * is running. Renders chunks-uploaded / total and the current verb. It has no
 * Cancel button: the host starts a push as a child process it keeps no handle
 * to, so it cannot stop one, and a button that did nothing would say otherwise.
 */

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Loader2 } from 'lucide-react';

export interface PushRetryState {
  chunkIndex: number;
  /** 1-based attempt number; may be undefined when the engine emits a
   *  retry event without the optional attempt metadata. */
  attempt?: number;
  maxAttempts?: number;
}

export interface PushProgressDialogProps {
  open: boolean;
  /** Total chunks (0 until first event arrives). */
  totalChunks: number;
  /** Number of chunks with status `uploaded`. */
  uploadedChunks: number;
  /** Latest in-progress chunk index, if any. */
  currentChunkIndex: number | null;
  /** When non-null, the named chunk is mid-retry. Renders an amber tag
   *  without decrementing the progress count. */
  retryState?: PushRetryState | null;
}

export function PushProgressDialog({
  open,
  totalChunks,
  uploadedChunks,
  currentChunkIndex,
  retryState,
}: PushProgressDialogProps) {
  const percent =
    totalChunks > 0 ? Math.min(100, Math.round((uploadedChunks / totalChunks) * 100)) : 0;
  const retryLabel = retryState
    ? retryState.attempt != null && retryState.maxAttempts != null
      ? `Retrying chunk ${retryState.chunkIndex + 1}${
          totalChunks > 0 ? ` of ${totalChunks}` : ''
        } (attempt ${retryState.attempt} of ${retryState.maxAttempts})`
      : 'Retrying…'
    : null;

  return (
    <Dialog open={open}>
      <DialogContent
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Uploading backup</DialogTitle>
          <DialogDescription>
            Encrypting and uploading the profile to your backup. This window stays open
            until the upload finishes.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
          <div className="flex-1 text-sm">
            {totalChunks === 0 ? (
              <span>Preparing chunks…</span>
            ) : (
              <span>
                Uploading chunk {currentChunkIndex !== null ? currentChunkIndex + 1 : uploadedChunks}{' '}
                of {totalChunks}
              </span>
            )}
          </div>
        </div>
        {retryLabel && (
          <div
            className="rounded-md border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-xs text-status-warning"
            data-testid="push-retry-tag"
            role="status"
            aria-live="polite"
          >
            {retryLabel}
          </div>
        )}
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${percent}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground" data-testid="push-progress-text">
          {uploadedChunks} of {totalChunks || '?'} chunks uploaded ({percent}%).
        </p>
      </DialogContent>
    </Dialog>
  );
}
