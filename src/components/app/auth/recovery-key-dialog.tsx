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
 *
 * The one exception is a file that gives no key (`key-not-read`). There is nothing to keep then, so the page says what
 * the person still has, and leads on. It never deletes that file, and nothing says that the key is kept.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { GoButton, LowButton, SideButton, WorkingButton } from '@/components/app/board/parts';
import { LeftRows } from '@/components/app/board/left-for-you';
import { WorkRing } from '@/components/app/board/work-ring';
import { invoke, isTauriRuntime } from '@/lib/tauri-bridge';
import jsPDF from 'jspdf';
import { Check, File } from 'lucide-react';
import { holdPage } from '@/lib/page-hold';
import { stayOpen } from '@/components/leave-guard';
import { useToast } from '@/components/ui/toast';
import { copyName, dayInWords, keyFileName, keyText, readKeyFile, showKeyFile, TOTAL_WORDS, type KeyFile } from './key-file';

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
  /** Unknown when the file is from an earlier start. */
  email?: string;
  /** The account was made just now. A file from an earlier start can be of an account that nobody finished. */
  accountMade?: boolean;
  /** Called when the page is over. `isFileLeft`: a file that can still hold the key is there, so the start page leads back to it. */
  onContinue: (isFileLeft: boolean) => void;
}

/** Why there is no key: Endstate may not open the file now, the file holds something else, or it is not there. */
type NoKey = 'shut' | 'damaged' | 'gone';

/** The two texts are those of `read_text_file` in `cmd.rs`. */
function whyNoKey(err: unknown): NoKey {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes('File does not exist') ? 'gone' : text.includes('File is not text') ? 'damaged' : 'shut';
}

const REQUIRED_SAVES = 2;

export function RecoveryKeyDialog({
  open,
  recoveryKeySavedTo,
  email,
  accountMade = false,
  onContinue,
}: RecoveryKeyDialogProps) {
  const { showToast } = useToast();
  const [key, setKey] = useState<KeyFile | null>(null);
  const [noKey, setNoKey] = useState<NoKey | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [savedFile, setSavedFile] = useState(false);
  const [savedPdf, setSavedPdf] = useState(false);
  const [savedClipboard, setSavedClipboard] = useState(false);
  const [savingMethod, setSavingMethod] = useState<'file' | 'pdf' | null>(null);
  const savingMethodRef = useRef<'file' | 'pdf' | null>(null);
  const [continuing, setContinuing] = useState(false);
  const letGo = useRef<(() => void) | null>(null);
  // Without a key there is nothing to keep, and this page has no other way out.
  const hasNoKey = noKey !== null;
  useLayoutEffect(() => {
    if (!open || hasNoKey) return;
    const release = holdPage();
    letGo.current = release;
    return release;
  }, [open, hasNoKey]);

  useLayoutEffect(() => { if (open) stayOpen(); }, [open]);

  const wanted = useRef('');
  const read = useCallback(async () => {
    wanted.current = recoveryKeySavedTo;
    setIsReading(true);
    let found: KeyFile | null = null;
    let why: NoKey = 'damaged';
    try {
      found = readKeyFile(await invoke<string>('read_text_file', { path: recoveryKeySavedTo }));
    } catch (err) {
      console.error('[recovery key]', err);
      why = whyNoKey(err);
    }
    if (wanted.current !== recoveryKeySavedTo) return;
    setKey(found);
    setNoKey(found ? null : why);
    setIsReading(false);
  }, [recoveryKeySavedTo]);
  useEffect(() => {
    if (!open) return;
    void read();
    return () => { wanted.current = ''; };
  }, [open, read]);

  // Another page stands here now, and the button that the person pressed can be gone.
  const title = useRef<HTMLHeadingElement>(null);
  const isLost = noKey === 'damaged' || noKey === 'gone';
  useEffect(() => { if (hasNoKey) title.current?.focus({ preventScroll: true }); }, [hasNoKey, isLost]);

  const savesUsed = useMemo(
    () => Number(savedFile) + Number(savedPdf) + Number(savedClipboard),
    [savedFile, savedPdf, savedClipboard],
  );
  const canContinue = savesUsed >= REQUIRED_SAVES && !continuing;

  const words = useMemo(() => key?.words ?? [], [key]);
  const wordsJoined = useMemo(() => words.join(' '), [words]);
  // What stands in the file comes first. Today is the day of a key only when the account was made just now.
  const owner = useMemo(() => ({
    email: key?.email ?? email,
    madeOn: key?.madeOn ?? (accountMade ? new Date().toISOString().slice(0, 10) : undefined),
  }), [key, email, accountMade]);
  const name = copyName(recoveryKeySavedTo, owner);

  const handleSaveFile = useCallback(async () => {
    if (words.length !== TOTAL_WORDS || savingMethodRef.current) return;
    savingMethodRef.current = 'file';
    setSavingMethod('file');
    try {
      if (isTauriRuntime()) {
        const { save: saveDialog } = await import('@tauri-apps/plugin-dialog');
        const target = await saveDialog({
          title: 'Save recovery key',
          defaultPath: `${name}.txt`,
          filters: [{ name: 'Text', extensions: ['txt'] }],
        });
        if (!target) return; // user cancelled
        await invoke('write_text_file', { path: target, content: keyText(words, owner) });
      } else {
        // Browser-bridge mode: trigger a browser download instead.
        browserDownload(
          new Blob([keyText(words, owner)], { type: 'text/plain' }),
          `${name}.txt`,
        );
      }
      setSavedFile(true);
    } catch (err) {
      showToast(
        err instanceof Error ? `Save failed: ${err.message}` : 'Save failed',
        'error',
      );
    } finally {
      savingMethodRef.current = null;
      setSavingMethod(null);
    }
  }, [words, owner, name, showToast]);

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
          defaultPath: `${name}.pdf`,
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
      if (owner.email) doc.text(`Account: ${owner.email}`, pageWidth / 2, 84, { align: 'center' });
      if (owner.madeOn) doc.text(`Made on: ${dayInWords(owner.madeOn)}`, pageWidth / 2, 102, { align: 'center' });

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
        browserDownload(blob, `${name}.pdf`);
      }
      setSavedPdf(true);
    } catch (err) {
      showToast(
        err instanceof Error ? `Save failed: ${err.message}` : 'Save failed',
        'error',
      );
    } finally {
      savingMethodRef.current = null;
      setSavingMethod(null);
    }
  }, [words, owner, name, showToast]);

  const handleCopy = useCallback(async () => {
    if (words.length !== TOTAL_WORDS) return;
    try {
      await navigator.clipboard.writeText(wordsJoined);
      setSavedClipboard(true);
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
    let isFileLeft = false;
    try {
      await invoke('delete_file_silent', { path: recoveryKeySavedTo });
    } catch {
      isFileLeft = true;
      // The start of the app leaves this file alone, so the person has to know that it is there.
      showToast(`Endstate could not delete its own copy of your recovery key. Delete the file ${keyFileName(recoveryKeySavedTo)} in Endstate’s own folder`, 'warning', {
        stays: true, action: { label: 'Show the file', onClick: () => showKeyFile(recoveryKeySavedTo) },
      });
    }
    letGo.current?.();
    onContinue(isFileLeft);
  }, [canContinue, recoveryKeySavedTo, onContinue, showToast]);

  // Without the account that was just made, nobody knows whether one works.
  const unsure = 'An account can need this key if its password is lost';
  // The person can have moved the file. Only they know whether the key is lost.
  const [heading, sub] = noKey === 'gone' ? ['The file with your recovery key is not there any more', accountMade
    ? 'Your account works. If you moved the file, the key in it still works. If not, your password is the only way to your saves'
    : `If you moved the file, the key in it still works. ${unsure}`]
    : isLost ? ['Your recovery key is lost', accountMade ? 'Your account works. Your password is now the only way to your saves' : unsure]
    : noKey ? ['Endstate could not open your recovery key', accountMade ? 'Your account works, and your password opens your saves' : unsure]
      : ['Keep your recovery key', accountMade ? 'Without your password, only these 24 words open your online saves' : unsure];
  const ofWhom = [owner.email && `For ${owner.email}`, owner.madeOn && `${owner.email ? 'made' : 'Made'} on ${dayInWords(owner.madeOn)}`].filter(Boolean).join(', ');

  const isIncomplete = words.length !== TOTAL_WORDS || savingMethod !== null;
  return (
    <DialogPrimitive.Root open={open}>
      <DialogPrimitive.Portal>
        {/* The whole window, as the form before it. Nothing beside it leads away before the key is safe. */}
        <DialogPrimitive.Content
          className="tone-history fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none"
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
        >
          {/* The bar of every page, without a way out. */}
          <div aria-hidden="true" className="h-14 shrink-0 border-b border-border bg-panel" />
          <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full max-w-[988px] flex-col items-center justify-center px-6 py-4 text-center lg:py-6">
            <DialogPrimitive.Title ref={title} tabIndex={-1} className="text-[34px] font-semibold leading-[1.12] tracking-[-0.032em] outline-none lg:text-[46px] lg:leading-[1.12]">{heading}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-1.5 text-balance text-[15px] leading-snug text-muted-foreground lg:mt-3 lg:text-[17px]">{sub}</DialogPrimitive.Description>

            {noKey && (
              <>
                <LeftRows
                  className="mt-7 w-full max-w-[600px] border-t border-border text-left"
                  things={[{
                    key: 'file', name: keyFileName(recoveryKeySavedTo),
                    picture: <span className="tone-save flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-tone/25"><File className="h-[18px] w-[18px]" aria-hidden="true" /></span>,
                    says: noKey === 'damaged' ? 'Damaged' : noKey === 'gone' ? 'Not there any more' : 'In Endstate’s own folder on this computer. Keep this file until you have your key',
                    warns: isLost,
                    act: noKey !== 'gone' && <WorkingButton working={false} onClick={() => showKeyFile(recoveryKeySavedTo)}>Show the file</WorkingButton>,
                  }]}
                />
                {isLost ? <GoButton type="button" onClick={() => onContinue(false)} className="mt-6 bg-foreground text-background hover:bg-foreground/90">Go on</GoButton> : (
                  <>
                    <WorkingButton big working={isReading} onClick={() => void read()} className="mt-6 h-11 border-transparent bg-foreground px-[26px] text-[16px] text-background hover:bg-foreground/90 hover:text-background lg:h-12">Try again</WorkingButton>
                    <LowButton type="button" onClick={() => onContinue(true)} className="mt-2">Go on for now</LowButton>
                  </>
                )}
                {!isLost && <p className="mt-5 text-[13.5px] text-muted-foreground">You need the key only if you forget your password. Endstate cannot make a new one</p>}
              </>
            )}

            {key && ofWhom && <p className="mt-1.5 select-text break-words text-[13.5px] text-muted-foreground">{ofWhom}</p>}
            {words.length === TOTAL_WORDS && (
              <dl
                data-testid="recovery-key-grid"
                className="mt-4 grid w-full max-w-[720px] select-text grid-cols-4 gap-x-4 rounded-[18px] border border-foreground/[0.18] bg-panel px-4 py-3 text-left text-[14px] lg:mt-[26px] lg:gap-x-[30px] lg:gap-y-0.5 lg:px-[26px] lg:py-5 lg:text-[16px] lg:leading-[18px]"
                aria-label="Your 24-word recovery key"
              >
                {words.map((word, idx) => (
                  <div key={idx} className="flex items-baseline gap-3 py-[7px]">
                    <dt className="w-[22px] text-right tabular-nums text-muted-foreground">{idx + 1}</dt>
                    <dd className="font-semibold">{word}</dd>
                  </div>
                ))}
              </dl>
            )}

            {!noKey && <>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <SaveMethodButton label="Save to file" saved={savedFile} busy={savingMethod === 'file'} onClick={handleSaveFile} disabled={isIncomplete} />
                <SaveMethodButton label="Save as PDF" saved={savedPdf} busy={savingMethod === 'pdf'} onClick={handleSavePdf} disabled={isIncomplete} />
                <SaveMethodButton label="Copy" saved={savedClipboard} onClick={handleCopy} disabled={isIncomplete} />
              </div>

              <GoButton type="button" onClick={handleContinue} disabled={!canContinue} aria-busy={continuing || undefined} className="mt-4 bg-foreground text-background hover:bg-foreground/90" data-testid="recovery-key-continue">
                I have kept my recovery key
              </GoButton>
              <p role="status" className="mt-3 text-[13.5px] text-muted-foreground" data-testid="saves-progress">{savesUsed} of {REQUIRED_SAVES} ways used. Keep it in two places. Endstate cannot get the words back for you</p>
            </>}
          </div>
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
      className="gap-2 px-5 text-[15px] lg:px-[26px] lg:text-[16px]"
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
