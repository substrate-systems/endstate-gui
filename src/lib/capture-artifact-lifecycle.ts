import type { EndstateCaptureData } from '@/types';
import { sourceInventoryTotal } from './source-inventory';

export function shouldDeleteCaptureArtifact(
  isDevelopment: boolean,
  outputFormat: 'zip' | 'jsonc' | undefined,
): boolean {
  return !isDevelopment && outputFormat !== 'zip';
}

/**
 * Whether a finished capture holds nothing to save. A bundle that records native packages is a
 * capture even when no app resolved: its manifest sits inside the zip, which the text read cannot
 * open, and Save copies the bundle itself. An absent package count claims nothing.
 */
export function isEmptyCapture(
  draftText: string,
  data: Pick<EndstateCaptureData, 'outputFormat' | 'sourceInventoryCounts'> | undefined,
  outputPath: string | undefined,
): boolean {
  const holdsPackageBundle = data?.outputFormat === 'zip' && !!outputPath
    && sourceInventoryTotal(data.sourceInventoryCounts) > 0;
  const text = draftText.trim();
  return !holdsPackageBundle && (text === '' || text === '{}');
}
