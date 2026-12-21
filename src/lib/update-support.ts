import type { BundleType } from './tauri-bridge';

/** Where a person downloads the installers by hand when an update cannot install itself. */
export const RELEASES_URL = 'https://github.com/substrate-systems/endstate-gui/releases/latest';

/**
 * The Linux packages that tauri-plugin-updater can replace in place: it runs the package
 * manager for a deb or rpm, and rewrites an AppImage. A Linux binary that no bundler
 * stamped has no bundle type, and the updater would treat it as an AppImage and fail.
 * The set is the updater's own list of Linux bundle types, so it is fixed, not data.
 */
const UPDATABLE_LINUX_BUNDLES: ReadonlySet<BundleType> = new Set<BundleType>(['deb', 'rpm', 'appimage']);

export function canUpdateOnLinux(bundleType: BundleType | null): boolean {
  return bundleType !== null && UPDATABLE_LINUX_BUNDLES.has(bundleType);
}
