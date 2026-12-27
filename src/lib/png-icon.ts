/** Icons are data of other programs. Only a PNG data address reaches an image on the screen. */
export function pngOnly(value: unknown): string | undefined {
  return typeof value === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : undefined;
}

/** A text without the bytes of icons, for every log and diagnostic file. One save can hold megabytes of them. */
export function withoutIcons(text: string): string {
  return text.replace(/data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]*/g, '(icon)');
}
