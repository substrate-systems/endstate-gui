import type { LucideIcon } from 'lucide-react';

export type Look =
  | 'plain'
  /** Not part of what happens now. */
  | 'out'
  /** Turned off by the person. */
  | 'off'
  /** Waits for a choice. */
  | 'ask'
  /** Waits for a look, because something about it is unusual. */
  | 'look'
  /** Is there, and the computer has to restart first. */
  | 'restart'
  /** Went wrong, or cannot be done. */
  | 'bad'
  /** Is at work, or came just now. */
  | 'busy'
  /** Known, and its turn comes later. */
  | 'wait'
  /** Gone from here to another place on the screen. */
  | 'ghost'
  /** Left this computer. */
  | 'gone'
  | 'done';

/** One app, or one group of settings, on the screens that save and set up. */
export interface BoardItem {
  key: string;
  name: string;
  icon?: string;
  /** The picture for settings of the system, which have no icon. */
  glyph?: LucideIcon;
  /** What the letters of the tile come from, when that is not the name. */
  letters?: string;
  /** Name and state in words, for a screen reader. */
  spoken: string;
  /** The second line in the list. */
  note?: string;
  /** A difference that the icon view says too: under the name, or in the tip of an icon without a name. */
  iconNote?: string;
  look: Look;
  /** No app of a person, see `app-part`. */
  part?: boolean;
  /** What the app is called through all steps, when its name changes: another app can come in its place. */
  seat?: string;
  /** What the person chose for it. The tile turns once when that changes. */
  turn?: string;
  /** The tick in the list, when the person can change it there. */
  tick?: { on: boolean; label: string };
}

export interface BoardGroup {
  id: string;
  title: string;
  items: BoardItem[];
  /** One press for the whole group. */
  all?: { label: string; onPress: () => void };
}
