import { describe, it, expect, vi, afterEach } from 'vitest';
import { isWindowsHost } from './host-os';

describe('isWindowsHost', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is true for a Windows webview and false for Linux and macOS', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' });
    expect(isWindowsHost()).toBe(true);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36' });
    expect(isWindowsHost()).toBe(false);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' });
    expect(isWindowsHost()).toBe(false);
  });
});
