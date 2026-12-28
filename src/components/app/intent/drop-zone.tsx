/**
 * Files that a person drops on a page, or picks in a dialog (ADR-001).
 *
 * Accepts .endstate capture bundles (and the legacy .zip) plus bare manifest
 * files (.json, .jsonc, .json5).
 */

import { useState, useCallback, useEffect, useRef, type DragEvent, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { PROFILE_EXTENSIONS, isSupportedProfilePath } from '@/lib/profile-extensions';

const ACCEPTED_INPUT = PROFILE_EXTENSIONS.join(',');

interface DropAreaProps {
  onFileDrop: (files: File[]) => void;
  /** Called with the names of dropped or picked files the import does not accept. */
  onUnsupportedFiles: (fileNames: string[]) => void;
  /** In Tauri mode, use a native dialog instead of HTML file input */
  onBrowse?: () => void;
  disabled?: boolean;
  /** The page. `choose` opens the dialog. */
  children: (choose: () => void) => ReactNode;
}

interface NativeProfileDropFeedbackProps {
  visible: boolean;
}

/** What a page says while a file that it takes is over the window. */
export function NativeProfileDropFeedback({ visible }: NativeProfileDropFeedbackProps) {
  if (!visible) return null;

  return (
    <div
      className="tone-setup pointer-events-none fixed inset-3 z-50 flex items-center justify-center gap-3 rounded-[26px] border-2 border-dashed border-tone bg-background/90 text-[22px] font-semibold motion-safe:animate-fade-in"
      role="status"
      data-testid="native-profile-drop-feedback"
    >
      <Upload className="h-6 w-6 text-tone" aria-hidden="true" />
      Drop to open it
    </div>
  );
}

/** A page that takes a file anywhere. */
export function DropArea({ onFileDrop, onUnsupportedFiles, onBrowse, disabled = false, children }: DropAreaProps) {
  const [browserDragAccepted, setBrowserDragAccepted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (disabled) setBrowserDragAccepted(false);
  }, [disabled]);

  const isAcceptedFile = useCallback((file: File) => isSupportedProfilePath(file.name), []);

  const hasAcceptedBrowserFile = useCallback((files?: FileList) => {
    if (!files) return true;
    const candidates = Array.from(files);
    // Some browsers hide file names until drop. Preserve their native hover
    // feedback when no inspectable files are exposed yet.
    return candidates.length === 0 || candidates.some(isAcceptedFile);
  }, [isAcceptedFile]);

  const handleDragEnter = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      setBrowserDragAccepted(hasAcceptedBrowserFile(e.dataTransfer?.files));
    }
  }, [disabled, hasAcceptedBrowserFile]);

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      setBrowserDragAccepted(hasAcceptedBrowserFile(e.dataTransfer?.files));
    }
  }, [disabled, hasAcceptedBrowserFile]);

  const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // The file only went on to another part of the page.
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    setBrowserDragAccepted(false);
  }, []);

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setBrowserDragAccepted(false);

    if (disabled) return;

    const dropped = Array.from(e.dataTransfer.files);
    const files = dropped.filter(isAcceptedFile);
    const refused = dropped.filter((file) => !isAcceptedFile(file));
    if (dropped.length === 0 || refused.length > 0) {
      onUnsupportedFiles(refused.map((file) => file.name));
    }
    if (files.length > 0) {
      onFileDrop(files);
    }
  }, [disabled, isAcceptedFile, onFileDrop, onUnsupportedFiles]);

  const handleClick = useCallback(() => {
    if (disabled) return;
    if (onBrowse) {
      onBrowse();
    } else {
      fileInputRef.current?.click();
    }
  }, [disabled, onBrowse]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    const files = picked.filter(isAcceptedFile);
    const refused = picked.filter((file) => !isAcceptedFile(file));
    if (refused.length > 0) {
      onUnsupportedFiles(refused.map((file) => file.name));
    }
    if (files.length > 0) {
      onFileDrop(files);
    }
    // Reset so the same file can be selected again
    e.target.value = '';
  }, [isAcceptedFile, onFileDrop, onUnsupportedFiles]);

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex min-h-0 flex-1 flex-col"
      data-testid="drop-zone"
    >
      {children(handleClick)}
      <NativeProfileDropFeedback visible={!disabled && browserDragAccepted} />

      {/* eslint-disable-next-line react/forbid-elements -- hidden file picker; there is no shadcn file-input primitive */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_INPUT}
        onChange={handleFileInput}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />
    </div>
  );
}
