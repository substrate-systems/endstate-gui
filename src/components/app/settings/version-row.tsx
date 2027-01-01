import { useEffect, useState } from 'react';
import { runUpdateCheck } from '@/components/UpdatePrompt';
import { ownUpdateLine, useOwnCheck, useOwnUpdate } from '@/lib/own-update';
import { isLinuxRuntime, isTauriRuntime } from '@/lib/tauri-bridge';
import { UPDATES_UNAVAILABLE, updateSupport, type UpdateSupport } from '@/lib/update-support';
import { RowButton, SettingRow } from './setting-rows';

/** `undefined` while the runtime has not answered. */
function useUpdateSupport(enabled: boolean): UpdateSupport | undefined {
  const [support, setSupport] = useState<UpdateSupport | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void updateSupport().then((answer) => { if (!cancelled) setSupport(answer); });
    return () => { cancelled = true; };
  }, [enabled]);
  return support;
}

/** Which Endstate this is, and whether there is a newer one. A press on the check also answers in a toast. */
export function VersionRow() {
  const desktop = isTauriRuntime();
  const support = useUpdateSupport(desktop);
  const found = useOwnUpdate();
  const check = useOwnCheck();
  // How far it is after the press stands at the foot of the screen.
  const line = found && (found.update.at === 'found' ? ownUpdateLine(found.update) : { text: 'There is a newer one' });
  const says = !desktop ? 'Updates are only available in the desktop app'
    : support === 'none' ? UPDATES_UNAVAILABLE
      : line?.text ?? (check === 'newest' ? 'The newest one' : check === 'failed' ? 'Endstate could not find out whether it is the newest one' : 'Not checked yet');
  return (
    <SettingRow title={`Version ${__APP_VERSION__}${isLinuxRuntime() ? ', preview for Linux' : ''}`} says={says} warns={!line && check === 'failed'}>
      {line && 'press' in line && <RowButton onClick={found?.onPress}>{line.press}</RowButton>}
      {!line && support !== 'none' && (
        <RowButton disabled={!desktop || support === undefined} onClick={() => void runUpdateCheck({ manual: true })}>{check ? 'Check again' : 'Check for updates'}</RowButton>
      )}
    </SettingRow>
  );
}
