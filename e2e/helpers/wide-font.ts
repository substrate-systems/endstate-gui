import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

const FAMILY = 'Wide Test Font';
const face = (file: string, weight: string) => {
  const data = readFileSync(fileURLToPath(new URL(`../fixtures/wide-font/${file}`, import.meta.url))).toString('base64');
  return `@font-face { font-family: '${FAMILY}'; font-weight: ${weight}; font-display: block; src: url(data:font/woff2;base64,${data}) format('woff2'); }`;
};

/**
 * Shows the app in DejaVu Sans, which many Linux systems use when a page names no font that they have. It is wider than
 * the fonts of Windows and macOS, so a screen that has room for it has room for the others. The font comes with the
 * tests, so that they measure the same on every machine.
 */
export async function useWideFont(page: Page) {
  const css = `${face('DejaVuSans.woff2', '100 599')} ${face('DejaVuSans-Bold.woff2', '600 900')} * { font-family: '${FAMILY}', sans-serif !important; }`;
  await page.addInitScript((text) => {
    const add = () => { const style = document.createElement('style'); style.textContent = text; document.head.append(style); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
  }, css);
}

/** Whether the page has this font by now. Without it, a test would measure the font of the machine. */
export const hasWideFont = (page: Page) => page.evaluate((family) => document.fonts.ready.then(() => [...document.fonts].some((one) => one.family.includes(family) && one.status === 'loaded')), FAMILY);
