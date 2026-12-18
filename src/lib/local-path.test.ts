import { describe, expect, it } from 'vitest';
import { joinLocalPath, withLocalFileName } from './local-path';

describe('joinLocalPath', () => {
  it('joins with the separator the backend path uses', () => {
    expect(joinLocalPath('/home/user/.cache/endstate/captures', 'recovery-1.txt')).toBe(
      '/home/user/.cache/endstate/captures/recovery-1.txt',
    );
    expect(joinLocalPath('C:\\Users\\me\\AppData\\Local\\Endstate\\cache\\captures', 'recovery-1.txt')).toBe(
      'C:\\Users\\me\\AppData\\Local\\Endstate\\cache\\captures\\recovery-1.txt',
    );
  });

  it('does not double a trailing separator', () => {
    expect(joinLocalPath('/home/user/Setups/', 'work.jsonc')).toBe('/home/user/Setups/work.jsonc');
  });

  it('lets a rename check the folder the file lives in, not the top-level folder', () => {
    const folder = withLocalFileName('/home/user/Setups/desk/manifest.jsonc', '');
    expect(joinLocalPath(folder, 'work.jsonc')).toBe('/home/user/Setups/desk/work.jsonc');
  });
});
