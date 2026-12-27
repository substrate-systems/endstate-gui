import type { MouseEvent } from 'react';

/** A press that is the second half of a double click was meant for what stood there before. */
export const once = (run: () => void) => (event: MouseEvent) => { if (event.detail < 2) run(); };
