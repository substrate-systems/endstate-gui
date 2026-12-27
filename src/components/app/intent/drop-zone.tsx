/**
 * DropZone - File drop target for importing profiles (ADR-001)
 *
 * Accepts .endstate capture bundles (and the legacy .zip) plus bare manifest
 * files (.json, .jsonc, .json5). Renders as a prominent drop area within the Set up flow.
 */

import { useState, useCallback, useEffect, useRef, type DragEvent } from 'react';
import { motion } from 'framer-motion';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { prefersReducedMotion } from '@/lib/motion';
import {
  PROFILE_EXTENSIONS,
  extensionListPhrase,
  isSupportedProfilePath,
} from '@/lib/profile-extensions';

const ACCEPTED_INPUT = PROFILE_EXTENSIONS.join(',');
// Built from the same list as the refusal message, so the two always agree.
const ACCEPTED_HINT = `Endstate opens ${extensionListPhrase(PROFILE_EXTENSIONS)} files`;

interface DropZoneProps {
  onFileDrop: (files: File[]) => void;
  /** Called with the names of dropped or picked files the import does not accept. */
  onUnsupportedFiles: (fileNames: string[]) => void;
  /** In Tauri mode, use a native dialog instead of HTML file input */
  onBrowse?: () => void;
  disabled?: boolean;
  /** Controlled native Tauri drag state. App owns the native listener. */
  nativeDragAccepted?: boolean;
}

interface NativeProfileDropFeedbackProps {
  visible: boolean;
}

export function NativeProfileDropFeedback({ visible }: NativeProfileDropFeedbackProps) {
  if (!visible) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="fixed inset-x-6 bottom-6 z-50 flex items-center justify-center gap-2 rounded-2xl border border-tone bg-background/95 px-5 py-4 text-sm font-medium text-tone shadow-lg backdrop-blur"
      role="status"
      data-testid="native-profile-drop-feedback"
    >
      <Upload className="h-4 w-4" aria-hidden="true" />
      Drop to open it
    </motion.div>
  );
}

export function DropZone({
  onFileDrop,
  onUnsupportedFiles,
  onBrowse,
  disabled = false,
  nativeDragAccepted = false,
}: DropZoneProps) {
  const [browserDragAccepted, setBrowserDragAccepted] = useState(false);
  const reduced = prefersReducedMotion();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isDragOver = !disabled && (browserDragAccepted || nativeDragAccepted);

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
    <motion.div
      onClick={handleClick}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      animate={isDragOver && !reduced ? { scale: 1.01 } : { scale: 1 }}
      transition={{ duration: 0.15 }}
      className={cn(
        'relative flex items-center justify-center gap-3.5 rounded-[20px] border-2 border-dashed px-4 py-3 transition-colors duration-200 motion-reduce:transition-none',
        disabled ? 'cursor-not-allowed border-border opacity-50' : isDragOver ? 'border-tone bg-tone/10' : 'cursor-pointer border-border hover:border-tone/60',
      )}
      data-testid="drop-zone"
      role="region"
      aria-label="Drop a saved file"
    >
      <Upload className={cn('h-[18px] w-[18px] shrink-0', isDragOver ? 'text-tone' : 'text-muted-foreground')} aria-hidden="true" />
      <div className="min-w-0 flex-1 leading-snug">
        <p className="text-[14.5px] font-medium">{isDragOver ? 'Drop to open it' : 'Drop a saved file here'}</p>
        <p className="text-[13px] text-muted-foreground">{ACCEPTED_HINT}</p>
      </div>
      {/* The button opens the same dialog as a click on the zone, for the keyboard. */}
      <Button variant="secondary" size="sm" className="shrink-0 rounded-full" disabled={disabled} onClick={(event) => { event.stopPropagation(); handleClick(); }}>Choose a file</Button>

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
    </motion.div>
  );
}
