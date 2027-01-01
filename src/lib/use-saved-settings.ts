/** Of which apps the last save of this computer has settings, for the sentences in Manage that say so. */

import { useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../settings';
import type { Looked } from './manage-known';
import { inspectProfileContents } from './profile-contents';
import { contentsOf, settingsIn } from './save-contents';
import type { Look } from './use-manage-look';

/**
 * Reads the last save once for each look that found an app to update by hand. Undefined until the answer is there, when
 * the save is of another computer, and when the engine cannot read it. Then no sentence speaks of saved settings.
 */
export function useSavedSettings(settings: AppSettings, look: Look | null): Looked['hasSettings'] {
  const [read, setRead] = useState<{ mark: string; hasSettings: Looked['hasSettings'] }>();
  const answer = look?.apps.phase === 'answered' ? look.apps.answer : null;
  const newest = look?.kept?.list?.newest;
  const file = newest?.file || look?.save;
  const mark = look && file && answer?.changes?.sameComputer && answer.apps.some(({ manual }) => manual) ? [file, newest?.id, look.at].join('\n') : null;
  const given = useRef(settings);
  given.current = settings;
  useEffect(() => {
    if (!mark || !file) return;
    let wanted = true;
    inspectProfileContents(given.current, file).then(
      (data) => { if (wanted) setRead({ mark, hasSettings: settingsIn(contentsOf(data)) }); },
      // The save can be read or not: the rest of the screen does not wait for this.
      () => {},
    );
    return () => { wanted = false; };
  }, [mark, file]);
  return read && read.mark === mark ? read.hasSettings : undefined;
}
