/** Append file names to an absolute path returned by the desktop backend. */
export function joinLocalPath(directory: string, ...names: string[]): string {
  const separator = directory.startsWith('/') ? '/' : '\\';
  const hasSeparator = directory.endsWith('/') || (separator === '\\' && directory.endsWith('\\'));
  return directory + (hasSeparator ? '' : separator) + names.join(separator);
}

export function withLocalFileName(path: string, name: string): string {
  const slash = path.lastIndexOf('/');
  const separator = path.startsWith('/') ? slash : Math.max(slash, path.lastIndexOf('\\'));
  return path.slice(0, separator + 1) + name;
}
