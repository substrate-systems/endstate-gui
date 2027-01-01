/**
 * Recovery-key generation/presentation/verification dialog.
 *
 * **Load-bearing per Hosted Backup contract §1**: this dialog is the only
 * thing standing between a user who skips saving the recovery key and
 * permanent data loss when they forget their passphrase. The contract
 * mandate is:
 *
 *   - At least two save methods must be used before the user can continue
 *   - The user CANNOT dismiss the dialog without completing two saves
 *
 * Implementation specifics:
 *
 *   - Uses Radix `DialogPrimitive` directly (not the shared `DialogContent`
 *     wrapper) because the wrapper renders an X close button that we must
 *     not show.
 *   - `onEscapeKeyDown` and `onPointerDownOutside` are both prevented.
 *   - On Continue, the engine's temp recovery file at `recoveryKeySavedTo`
 *     is deleted via the existing `delete_file_silent` Tauri command.
 *
 * If you ever feel tempted to add an escape hatch to "be nicer" — don't.
 * The trust model is structural: there is no Endstate-side recovery if both
 * passphrase and key are lost. See contract §1 and §6.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { GoButton, SideButton } from '@/components/app/board/parts';
import { WorkRing } from '@/components/app/board/work-ring';
import { invoke, isTauriRuntime } from '@/lib/tauri-bridge';
import jsPDF from 'jspdf';
import { Check } from 'lucide-react';
import { holdPage } from '@/lib/page-hold';
import { stayOpen } from '@/components/leave-guard';
import { useToast } from '@/components/ui/toast';
import { Problem } from './form-parts';

/**
 * Trigger a browser-side download with the given Blob + filename. Used in
 * browser-bridge mode where @tauri-apps/plugin-dialog isn't available.
 */
function browserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface RecoveryKeyDialogProps {
  open: boolean;
  /** Engine-written temp file containing the 24-word mnemonic. */
  recoveryKeySavedTo: string;
  email: string;
  /** Called once the user has used 2+ save methods and clicked Continue. */
  onContinue: () => void;
}

const REQUIRED_SAVES = 2;
const TOTAL_WORDS = 24;

export function RecoveryKeyDialog({
  open,
  recoveryKeySavedTo,
  email,
  onContinue,
}: RecoveryKeyDialogProps) {
  const { showToast } = useToast();
  const [words, setWords] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savedFile, setSavedFile] = useState(false);
  const [savedPdf, setSavedPdf] = useState(false);
  const [savedClipboard, setSavedClipboard] = useState(false);
  const [savingMethod, setSavingMethod] = useState<'file' | 'pdf' | null>(null);
  const savingMethodRef = useRef<'file' | 'pdf' | null>(null);
  const [continuing, setContinuing] = useState(false);
  const letGo = useRef<(() => void) | null>(null);
  // Without a key there is nothing to keep, and this page has no other way out.
  const hasNoKey = loadError !== null;
  useLayoutEffect(() => {
    if (!open || hasNoKey) return;
    const release = holdPage();
    letGo.current = release;
    return release;
  }, [open, hasNoKey]);

  useLayoutEffect(() => { if (open) stayOpen(); }, [open]);

  // Load mnemonic from engine's temp file
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const content = await invoke<string>('read_text_file', {
          path: recoveryKeySavedTo,
        });
        if (cancelled) return;
        // Engine v2.0.0 writes a header of `#`-prefixed comment lines
        // before the mnemonic. Skip those and blank lines, then collect
        // whitespace-separated tokens from the remaining body.
        const parsed = content
          .split(/\r?\n/)
          .filter((line) => {
            const trimmed = line.trim();
            return trimmed.length > 0 && !trimmed.startsWith('#');
          })
          .join(' ')
          .split(/\s+/)
          .filter((w) => w.length > 0);
        if (parsed.length !== TOTAL_WORDS) {
          setLoadError(
            `Expected ${TOTAL_WORDS} words, got ${parsed.length}. Contact support before retrying.`,
          );
          return;
        }
        setLoadError(null);
        setWords(parsed);
      } catch (err) {
        if (cancelled) return;
        setLoadError(
          err instanceof Error
            ? `Could not read recovery key: ${err.message}`
            : 'Could not read recovery key file.',
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, recoveryKeySavedTo]);

  const savesUsed = useMemo(
    () => Number(savedFile) + Number(savedPdf) + Number(savedClipboard),
    [savedFile, savedPdf, savedClipboard],
  );
  const canContinue = savesUsed >= REQUIRED_SAVES && !continuing;

  const wordsJoined = useMemo(() => words.join(' '), [words]);

  const handleSaveFile = useCallback(async () => {
    if (words.length !== TOTAL_WORDS || savingMethodRef.current) return;
    savingMethodRef.current = 'file';
    setSavingMethod('file');
    try {
      if (isTauriRuntime()) {
        const { save: saveDialog } = await import('@tauri-apps/plugin-dialog');
        const target = await saveDialog({
          title: 'Save recovery key',
          defaultPath: 'endstate-recovery-key.txt',
          filters: [{ name: 'Text', extensions: ['txt'] }],
        });
        if (!target) return; // user cancelled
        await invoke('write_text_file', { path: target, content: wordsJoined + '\n' });
      } else {
        // Browser-bridge mode: trigger a browser download instead.
        browserDownload(
          new Blob([wordsJoined + '\n'], { type: 'text/plain' }),
          'endstate-recovery-key.txt',
        );
      }
      setSavedFile(true);
      showToast('Recovery key saved to file', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? `Save failed: ${err.message}` : 'Save failed',
        'error',
      );
    } finally {
      savingMethodRef.current = null;
      setSavingMethod(null);
    }
  }, [words, wordsJoined, showToast]);

  const handleSavePdf = useCallback(async () => {
    if (words.length !== TOTAL_WORDS || savingMethodRef.current) return;
    savingMethodRef.current = 'pdf';
    setSavingMethod('pdf');
    try {
      let target: string | null = null;
      if (isTauriRuntime()) {
        const { save: saveDialog } = await import('@tauri-apps/plugin-dialog');
        target = await saveDialog({
          title: 'Save recovery key as PDF',
          defaultPath: 'endstate-recovery-key.pdf',
          filters: [{ name: 'PDF', extensions: ['pdf'] }],
        });
        if (!target) return;
      }
      const doc = new jsPDF({ unit: 'pt', format: 'letter' });
      const pageWidth = doc.internal.pageSize.getWidth();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('Endstate recovery key', pageWidth / 2, 60, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.text(`Account: ${email}`, pageWidth / 2, 84, { align: 'center' });
      doc.text(`Generated: ${new Date().toISOString().slice(0, 10)}`, pageWidth / 2, 102, {
        align: 'center',
      });

      // 4 columns x 6 rows numbered grid
      const startY = 160;
      const colWidth = (pageWidth - 120) / 4;
      const rowHeight = 30;
      doc.setFont('courier', 'normal');
      doc.setFontSize(13);
      for (let i = 0; i < TOTAL_WORDS; i++) {
        const col = i % 4;
        const row = Math.floor(i / 4);
        const x = 60 + col * colWidth;
        const y = startY + row * rowHeight;
        const numberLabel = String(i + 1).padStart(2, '0');
        doc.text(`${numberLabel}. ${words[i]}`, x, y);
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(
        'Save this somewhere safe. If you forget your password, this is the only way back in. Endstate cannot recover it for you.',
        pageWidth / 2,
        startY + 6 * rowHeight + 30,
        { align: 'center', maxWidth: pageWidth - 120 },
      );

      if (target) {
        // Tauri runtime: hand the base64 payload to the small
        // `write_file_base64` Tauri command that decodes and writes raw bytes.
        const dataUri = doc.output('datauristring');
        const dataBase64 = dataUri.split(',', 2)[1] ?? '';
        await invoke('write_file_base64', { path: target, dataBase64 });
      } else {
        // Browser-bridge mode: blob download.
        const blob = doc.output('blob');
        browserDownload(blob, 'endstate-recovery-key.pdf');
      }
      setSavedPdf(true);
      showToast('Recovery key saved as PDF', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? `Save failed: ${err.message}` : 'Save failed',
        'error',
      );
    } finally {
      savingMethodRef.current = null;
      setSavingMethod(null);
    }
  }, [words, email, showToast]);

  const handleCopy = useCallback(async () => {
    if (words.length !== TOTAL_WORDS) return;
    try {
      await navigator.clipboard.writeText(wordsJoined);
      setSavedClipboard(true);
      showToast('Recovery key copied to clipboard', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? `Copy failed: ${err.message}` : 'Copy failed',
        'error',
      );
    }
  }, [words, wordsJoined, showToast]);

  const handleContinue = useCallback(async () => {
    if (!canContinue) return;
    setContinuing(true);
    try {
      await invoke('delete_file_silent', { path: recoveryKeySavedTo });
    } catch {
      // The start of the app leaves this file alone, so the person has to know that it is there.
      showToast(`Endstate could not delete its own copy of your recovery key. Delete this file: ${recoveryKeySavedTo}`, 'warning', { stays: true });
    }
    letGo.current?.();
    onContinue();
  }, [canContinue, recoveryKeySavedTo, onContinue, showToast]);

  const isIncomplete = words.length !== TOTAL_WORDS || savingMethod !== null;
  return (
    <DialogPrimitive.Root open={open}>
      <DialogPrimitive.Portal>
        {/* The whole window, as the form before it. Nothing beside it leads away before the key is safe. */}
        <DialogPrimitive.Content
          className="tone-history fixed inset-0 z-50 overflow-y-auto bg-background text-foreground outline-none"
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <div className="mx-auto flex min-h-full max-w-[668px] flex-col items-center justify-center px-6 py-6 text-center">
            <DialogPrimitive.Title className="text-[34px] font-semibold leading-[1.12] tracking-[-0.032em] lg:text-[46px] lg:leading-[1.12]">Keep your recovery key</DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-1.5 text-balance text-[15px] leading-snug text-muted-foreground lg:mt-3 lg:text-[17px]">
              Without your password, these 24 words are the only way back to your saves. Endstate cannot get them back for you
            </DialogPrimitive.Description>

            {loadError && <div className="mt-[22px]"><Problem text={loadError} /></div>}

            {words.length === TOTAL_WORDS && (
              <dl
                data-testid="recovery-key-grid"
                className="mt-[22px] grid w-full select-text grid-cols-4 gap-x-3 gap-y-2 rounded-2xl border border-foreground/[0.14] bg-panel px-[18px] py-4 text-left text-[15px]"
                aria-label="Your 24-word recovery key"
              >
                {words.map((word, idx) => (
                  <div key={idx} className="flex items-baseline gap-2">
                    <dt className="w-5 text-right text-[13px] tabular-nums text-muted-foreground">{idx + 1}</dt>
                    <dd className="font-medium">{word}</dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <SaveMethodButton label="Save to file" saved={savedFile} busy={savingMethod === 'file'} onClick={handleSaveFile} disabled={isIncomplete} />
              <SaveMethodButton label="Save as PDF" saved={savedPdf} busy={savingMethod === 'pdf'} onClick={handleSavePdf} disabled={isIncomplete} />
              <SaveMethodButton label="Copy" saved={savedClipboard} onClick={handleCopy} disabled={isIncomplete} />
            </div>
            <p className="mt-3 text-[13.5px] text-muted-foreground" data-testid="saves-progress">{savesUsed} of {REQUIRED_SAVES} ways used. Keep it in two places</p>

            <GoButton type="button" onClick={handleContinue} disabled={!canContinue} aria-busy={continuing || undefined} className="mt-5 h-12 w-full max-w-[340px] bg-foreground text-background hover:bg-foreground/90" data-testid="recovery-key-continue">
              I have kept my recovery key
            </GoButton>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function SaveMethodButton({ label, saved, busy = false, onClick, disabled }: { label: string; saved: boolean; busy?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <SideButton
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="h-11 gap-2 px-5 text-[15px] lg:h-11"
      data-testid={`save-method-${label.replace(/\s+/g, '-').toLowerCase()}`}
      data-saved={saved ? 'true' : 'false'}
      aria-busy={busy || undefined}
    >
      {busy ? <WorkRing className="h-4 w-4" /> : saved && <Check className="h-4 w-4" aria-hidden="true" />}
      {label}
      {saved && <span className="sr-only"> (saved)</span>}
    </SideButton>
  );
}
