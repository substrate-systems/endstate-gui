/** The icons that passed. The same one comes with each event and each answer, and to read all of its letters again takes long. */
const passed = new Map<string, string>();
/** More icons than a computer has apps. */
const MOST = 2000;

/** Icons are data of other programs. Only a PNG data address reaches an image on the screen. The same icon is the same text each time. */
export function pngOnly(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const known = passed.get(value);
  if (known || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return known;
  if (passed.size >= MOST) passed.clear();
  passed.set(value, value);
  return value;
}

/** A text without the bytes of icons, for every log and diagnostic file. One save can hold megabytes of them. */
export function withoutIcons(text: string): string {
  return text.replace(/data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]*/g, '(icon)');
}
