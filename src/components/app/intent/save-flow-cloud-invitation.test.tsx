/**
 * One-time post-capture Endstate Cloud invitation.
 *
 * PRINCIPLES.md §1: "There will never be a nag screen." These tests are the
 * mechanical proof of that promise for this surface — the invitation is offered
 * at most once, only after a capture the user actually saved, never to an
 * active subscriber, never alongside the auto-backup consent dialog, never on a
 * failed / cancelled / unsaved capture, never on the restore surface, and never
 * again once answered. The persisted flag is written BEFORE the card renders,
 * so a crash mid-presentation spends the invitation rather than re-arming it.
 *
 * PRINCIPLES.md §7 (no telemetry) and §1 ("Free does not mean reduced"): the
 * card is presentational and gated entirely on locally persisted settings — no
 * network call, no measurement, and it withholds nothing from the local flow.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { looks } from '../../../test/fake-look';
import { install, openSetup } from '../../../test/setup-flow';
import { capture } from '../../../test/save-flow';
import { SaveFlow, type SaveFlowProps } from './save-flow';
import { SetupFlow } from './setup-flow';

const INVITATION = 'save-flow-cloud-invitation';

const captureResult = capture();

/** Baseline: every eligibility condition holds. */
const eligibleProps: Partial<SaveFlowProps> = {
  cloudInvitationShownAt: null,
  cloudInvitationDismissed: false,
  endstateCloudAvailable: true,
  cloudInvitationManagedAccountSeen: false,
  hostedBackupSupported: false,
  hostedBackupSignedIn: false,
  hostedBackupSubscriptionStatus: undefined,
  autoBackupConsentPending: false,
  onCloudInvitationShown: vi.fn(() => true),
  onCloudInvitationDismissed: vi.fn(() => true),
};

function renderSaveFlow(overrides: Partial<SaveFlowProps> = {}) {
  const onSaveToFile = overrides.onSaveToFile ?? vi.fn().mockResolvedValue({
    saved: true,
    path: 'C:\\Users\\test\\Documents\\capture.endstate',
  });
  renderWithProviders(
    <SaveFlow
      open
      onBack={vi.fn()}
      engineConnected={true}
      isRunning={false}
      captureStage={null}
      liveAppEvents={[]}
      onCaptureWithout={vi.fn()}
      onStartCapture={vi.fn().mockResolvedValue(captureResult)}
      {...eligibleProps}
      {...overrides}
      onSaveToFile={onSaveToFile}
    />,
  );
}

/** Scan → done. The capture succeeded but nothing has been saved yet. */
async function scan() {
  await screen.findByRole('button', { name: 'Save' });
}

/** Scan → save. Reaches the `saved` terminal card. */
async function scanAndSave() {
  await scan();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('heading', { name: 'Saved, but not everything' });
}

describe('SaveFlow — post-capture cloud invitation', () => {
  describe('eligibility', () => {
    it('presents the invitation once a capture has been captured AND saved', async () => {
      renderSaveFlow();
      await scanAndSave();

      expect(screen.getByTestId(INVITATION)).toBeInTheDocument();
    });

    it('does not present it on a successful capture that has not been saved', async () => {
      renderSaveFlow();
      await scan();

      expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('does not present it when the save dialog was cancelled', async () => {
      const onSaveToFile = vi.fn().mockResolvedValue({ saved: false });
      renderSaveFlow({ onSaveToFile });
      await scan();
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(onSaveToFile).toHaveBeenCalledTimes(1));
      expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('does not present it when the capture failed', async () => {
      renderSaveFlow({
        onStartCapture: vi.fn().mockRejectedValue(new Error('winget is unavailable')),
      });
      await screen.findByRole('heading', { name: /couldn't look for your apps/ });
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('does not present it when the save failed', async () => {
      renderSaveFlow({
        onSaveToFile: vi.fn().mockRejectedValue(new Error('The destination is unavailable')),
      });
      await scan();
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      await screen.findByText('Not saved.');
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('does not present it when it has already been shown once', async () => {
      renderSaveFlow({ cloudInvitationShownAt: '2026-08-01T10:00:00.000Z' });
      await scanAndSave();

      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('does not present it when the user has already dismissed it', async () => {
      renderSaveFlow({ cloudInvitationDismissed: true });
      await scanAndSave();

      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('does not present it after a managed Endstate Cloud account was seen', async () => {
      renderSaveFlow({
        cloudInvitationManagedAccountSeen: true,
      });
      await scanAndSave();

      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it.each([
      ['active', 'active' as const],
      ['grace', 'grace' as const],
      ['cancelled', 'cancelled' as const],
      ['none', 'none' as const],
    ])('does not present it to a currently signed-in %s Endstate Cloud user', async (_label, subscriptionStatus) => {
      renderSaveFlow({ hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: subscriptionStatus });
      await scanAndSave();

      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('presents it to a first-time signed-out managed user', async () => {
      renderSaveFlow({ hostedBackupSignedIn: false, hostedBackupSubscriptionStatus: undefined });
      await scanAndSave();

      expect(screen.getByTestId(INVITATION)).toBeInTheDocument();
    });

    it('does not present it when Endstate Cloud is unavailable', async () => {
      renderSaveFlow({ endstateCloudAvailable: false });
      await scanAndSave();

      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('does not present it while the auto-backup consent prompt is open or pending', async () => {
      renderSaveFlow({ autoBackupConsentPending: true });
      await scanAndSave();

      // Never two prompts from one capture.
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('never presents it on the restore surface, including a completed restore', async () => {
      const profile = { name: 'work-pc', path: 'C:\\profiles\\work-pc.jsonc' };
      renderWithProviders(
        <SetupFlow
          profiles={[profile]}
          onBack={vi.fn()}
          onOpenProfilesFolder={vi.fn()}
          onRefreshProfiles={vi.fn().mockResolvedValue(undefined)}
          onFileDrop={vi.fn()}
          onUnsupportedFiles={vi.fn()}
          onDeleteProfile={vi.fn()}
          isRunning={false}
          setupProgress={null}
          liveAppEvents={[]}
          onPreview={looks(vi.fn().mockResolvedValue({
            installed: 1,
            alreadyPresent: 0,
            appEvents: [],
            actions: [{ type: 'install', id: 'vlc', ref: 'VideoLAN.VLC', status: 'to_install', message: '' }],
          }))}
          onApply={vi.fn().mockResolvedValue({
            success: true,
            installed: 1,
            alreadyPresent: 0,
            failed: 0,
            skipped: 0,
            appEvents: [],
            dryRun: false,
          })}
        />,
      );

      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
      await openSetup(profile.name);
      await install();
      await screen.findByRole('button', { name: 'Done' });
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });
  });

  describe('record before present', () => {
    it('re-checks eligibility after a deferred native save when sign-in state changes', async () => {
      let resolveSave!: (outcome: { saved: boolean; path: string }) => void;
      const onSaveToFile = vi.fn(() => new Promise<{ saved: boolean; path: string }>((resolve) => {
        resolveSave = resolve;
      }));
      const { rerender } = renderWithProviders(
        <SaveFlow
          open
          onBack={vi.fn()}
          engineConnected={true}
          isRunning={false}
          captureStage={null}
          liveAppEvents={[]}
          onCaptureWithout={vi.fn()}
          onStartCapture={vi.fn().mockResolvedValue(captureResult)}
          onSaveToFile={onSaveToFile}
          {...eligibleProps}
        />,
      );
      await scan();
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      rerender(
        <SaveFlow
          open
          onBack={vi.fn()}
          engineConnected={true}
          isRunning={false}
          captureStage={null}
          liveAppEvents={[]}
          onCaptureWithout={vi.fn()}
          onStartCapture={vi.fn().mockResolvedValue(captureResult)}
          onSaveToFile={onSaveToFile}
          {...eligibleProps}
          hostedBackupSignedIn={true}
        />,
      );
      resolveSave({ saved: true, path: 'C:\\out.endstate' });

      await screen.findByRole('heading', { name: 'Saved, but not everything' });
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('persists the shown-at flag before the card renders', async () => {
      const renderedWhenRecorded: boolean[] = [];
      const onCloudInvitationShown = vi.fn(() => {
        // If the card were already mounted, a crash here would leave the
        // invitation un-recorded and it would return on the next capture.
        renderedWhenRecorded.push(screen.queryByTestId(INVITATION) !== null);
        return true;
      });

      renderSaveFlow({ onCloudInvitationShown });
      await scanAndSave();

      expect(onCloudInvitationShown).toHaveBeenCalledTimes(1);
      expect(renderedWhenRecorded).toEqual([false]);
      expect(screen.getByTestId(INVITATION)).toBeInTheDocument();
    });

    it('does not record anything when the invitation is not eligible', async () => {
      const onCloudInvitationShown = vi.fn();
      renderSaveFlow({ cloudInvitationDismissed: true, onCloudInvitationShown });
      await scanAndSave();

      expect(onCloudInvitationShown).not.toHaveBeenCalled();
    });

    it('does not render when durable invitation recording fails', async () => {
      const onCloudInvitationShown = vi.fn(() => false);
      renderSaveFlow({ onCloudInvitationShown });
      await scanAndSave();

      expect(onCloudInvitationShown).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('keeps the card visible after the parent records the shown-at flag', async () => {
      // The parent re-renders with cloudInvitationShownAt set the moment it is
      // recorded. The session latch, not the persisted flag, keeps the card up.
      const { rerender } = renderWithProviders(
        <SaveFlow
          open
          onBack={vi.fn()}
          engineConnected={true}
          isRunning={false}
          captureStage={null}
          liveAppEvents={[]}
          onCaptureWithout={vi.fn()}
          onStartCapture={vi.fn().mockResolvedValue(captureResult)}
          onSaveToFile={vi.fn().mockResolvedValue({ saved: true, path: 'C:\\out.endstate' })}
          {...eligibleProps}
        />,
      );
      await scanAndSave();
      expect(screen.getByTestId(INVITATION)).toBeInTheDocument();

      rerender(
        <SaveFlow
          open
          onBack={vi.fn()}
          engineConnected={true}
          isRunning={false}
          captureStage={null}
          liveAppEvents={[]}
          onCaptureWithout={vi.fn()}
          onStartCapture={vi.fn().mockResolvedValue(captureResult)}
          onSaveToFile={vi.fn().mockResolvedValue({ saved: true, path: 'C:\\out.endstate' })}
          {...eligibleProps}
          cloudInvitationShownAt="2026-08-08T09:00:00.000Z"
        />,
      );

      expect(screen.getByTestId(INVITATION)).toBeInTheDocument();
    });
  });

  describe('dismissal is permanent', () => {
    it.each([
      ['the user keeps it local', () => fireEvent.click(screen.getByRole('button', { name: 'Keep it local' }))],
      ['its close control is used', () => fireEvent.click(screen.getByRole('button', { name: 'Dismiss Endstate Cloud invitation' }))],
      ['Escape is pressed', () => fireEvent.keyDown(document, { key: 'Escape' })],
      ['the user clicks outside it', () => fireEvent.pointerDown(document.body)],
    ])('retires the invitation when %s', async (_gesture, dismissGesture) => {
      const onCloudInvitationDismissed = vi.fn(() => true);
      renderSaveFlow({ onCloudInvitationDismissed });
      await scanAndSave();

      dismissGesture();

      expect(onCloudInvitationDismissed).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('retires the invitation and routes to the hosted-backup pane on the primary action', async () => {
      const onCloudInvitationDismissed = vi.fn(() => true);
      const onOpenHostedBackup = vi.fn();
      renderSaveFlow({ onCloudInvitationDismissed, onOpenHostedBackup });
      await scanAndSave();

      fireEvent.click(screen.getByRole('button', { name: 'Open Endstate Cloud' }));

      expect(onCloudInvitationDismissed).toHaveBeenCalledTimes(1);
      expect(onOpenHostedBackup).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });

    it('stays visible when dismissal cannot be persisted', async () => {
      const onCloudInvitationDismissed = vi.fn(() => false);
      renderSaveFlow({ onCloudInvitationDismissed });
      await scanAndSave();

      fireEvent.click(screen.getByRole('button', { name: 'Keep it local' }));

      expect(onCloudInvitationDismissed).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId(INVITATION)).toBeInTheDocument();
    });

    // Does not lean on the parent having persisted and propagated the decision:
    // "Save another copy" re-enters the save path immediately, so the component
    // itself must treat the invitation as spent.
    it('does not return when another copy is saved in the same session', async () => {
      const onSaveToFile = vi
        .fn()
        .mockResolvedValue({ saved: true, path: 'C:\\Users\\test\\capture.endstate' });
      renderSaveFlow({ onSaveToFile });
      await scanAndSave();
      fireEvent.click(screen.getByRole('button', { name: 'Keep it local' }));

      fireEvent.click(screen.getByRole('button', { name: /save another copy/i }));
      await scanAndSave();

      expect(onSaveToFile).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('heading', { name: 'Saved, but not everything' })).toBeInTheDocument();
      expect(screen.queryByTestId(INVITATION)).not.toBeInTheDocument();
    });
  });

  describe('presentation', () => {
    it('announces itself politely without stealing focus or blocking', async () => {
      renderSaveFlow();
      await scanAndSave();

      const card = screen.getByTestId(INVITATION);
      expect(card).toHaveAttribute('role', 'status');
      expect(card).toHaveAttribute('aria-live', 'polite');
      // The completion actions stay reachable — nothing is gated behind it.
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });

    it('offers the cloud action without quoting a price', async () => {
      renderSaveFlow();
      await scanAndSave();

      expect(screen.getByRole('button', { name: 'Open Endstate Cloud' })).toBeInTheDocument();
      // No price: the GUI has no reliable price source, and an invitation that
      // quotes one is a sales surface.
      expect(screen.getByTestId(INVITATION).textContent).not.toMatch(/[€$£]|\/month|per month/i);
    });

    it('uses the same settings count as the scan and the receipt', async () => {
      // Guardrail: "must never compute counts differently across UI components".
      // Three apps have a module; only 2 modules actually captured.
      renderSaveFlow();
      await scan();
      expect(screen.getByRole('button', { name: /2\s*with settings/ })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await screen.findByRole('heading', { name: 'Saved, but not everything' });
      expect(
        screen.getByText('In the file: 3 apps, 2 with settings, 1 system setting'),
      ).toBeInTheDocument();
      expect(screen.getByTestId('save-receipt-contents')).toHaveTextContent('3 apps, 2 with settings, 1 system setting');
    });
  });
});
