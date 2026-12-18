import { describe, expect, it } from 'vitest';
import { joinLocalPath, withLocalFileName } from './local-path';

describe('joinLocalPath', () => {
  it('joins with the separator the backend path uses', () => {
    expect(joinLocalPath('/home/user/.local/share/Endstate/cache/captures', 'recovery-1.txt')).toBe(
      '/home/user/.local/share/Endstate/cache/captures/recovery-1.txt',
    );
    expect(joinLocalPath('C:\\Users\\me\\AppData\\Local\\Endstate\\cache\\captures', 'recovery-1.txt')).toBe(
      'C:\\Users\\me\\AppData\\Local\\Endstate\\cache\\captures\\recovery-1.txt',
    );
  });

  it('does not double a trailing separator', () => {
    expect(joinLocalPath('/home/user/Setups/', 'work.jsonc')).toBe('/home/user/Setups/work.jsonc');
  });

  it('joins the folder of an existing file with a new name, as the rename check does', () => {
    const folder = withLocalFileName('/home/user/Setups/desk/manifest.jsonc', '');
    expect(joinLocalPath(folder, 'work.jsonc')).toBe('/home/user/Setups/desk/work.jsonc');
  });
});
