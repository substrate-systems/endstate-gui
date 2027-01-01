/** A page that holds a recovery key which nobody has kept yet. Nothing takes it away: no shortcut, no opened file and no way back. */
let holds = 0;

export function holdPage(): () => void {
  holds += 1;
  let isHeld = true;
  return () => {
    if (isHeld) holds -= 1;
    isHeld = false;
  };
}

export const isPageHeld = (): boolean => holds > 0;
