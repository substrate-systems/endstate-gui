/**
 * Run undo removes the packages a setup installed. It has only run against the
 * engine's Linux and macOS lanes, so the Windows app hides it until the Windows
 * run in openspec/changes/describe-cross-os-setup/tasks.md (2.5) has passed.
 */
export function isWindowsHost(): boolean {
  return typeof navigator !== 'undefined' && /windows/i.test(navigator.userAgent);
}
