import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PullProgressDialog } from './pull-progress-dialog';
import { PushProgressDialog } from './push-progress-dialog';

// The host starts a push or a restore as a child process it keeps no handle to, so it cannot stop
// one. The Cancel button here called `engine_cancel`, which always answered NO_RUN_ACTIVE, so it
// toasted "Cancel failed" while the transfer ran on.
describe('backup progress dialogs', () => {
  it('offers no Cancel while a push runs, because nothing can stop it', () => {
    render(<PushProgressDialog open totalChunks={4} uploadedChunks={1} currentChunkIndex={1} />);

    expect(screen.getByText('Uploading backup')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
  });

  it('offers no Cancel while a restore runs, because nothing can stop it', () => {
    render(
      <PullProgressDialog
        open
        totalChunks={4}
        decryptedChunks={1}
        verifiedChunks={2}
        downloadedChunks={3}
        subPhase="verifying"
        currentChunkIndex={1}
      />,
    );

    expect(screen.getByText('Restoring backup')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
  });
});
