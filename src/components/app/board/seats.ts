/** Where the pictures of apps stood on the page that just went, so that they come from there on the page that follows. */

import { leftBehind, type Box } from '@/lib/motion';

interface Left {
  /** The frame around the apps, when the page had one. */
  frame?: Box & { height: number };
  /** The pictures in the window, by the identity of the app. */
  seats: ReadonlyMap<string, Box>;
}

const page = leftBehind<Left>();
let turned: ReadonlySet<string> = new Set();

/** A page says this as it goes. What goes with it in the same moment adds to it. */
export function leaveSeats(seats: ReadonlyMap<string, Box>, frame?: Left['frame']): void {
  const before = page.read();
  page.leave({ frame: frame ?? before?.frame, seats: new Map([...(before?.seats ?? []), ...seats]) });
}

/** What the page before this one left, or null when there was none just now. */
export const leftSeats = page.read;

/** The person chose something else for these apps on a page without the tray. It turns them when it is there again. */
export const willTurn = (apps: Iterable<string>): void => { turned = new Set(apps); };

export function takeTurned(): ReadonlySet<string> {
  const apps = turned;
  turned = new Set();
  return apps;
}
