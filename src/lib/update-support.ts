import { getBundleType, isLinuxRuntime, type BundleType } from './tauri-bridge';

/** Where a person downloads the installers by hand when an update cannot install itself. */
export const RELEASES_URL = 'https://github.com/substrate-systems/endstate-gui/releases/latest';

/** The one line that says a build cannot update itself, for the Settings card and a manual check. */
export const UPDATES_UNAVAILABLE = 'Updates are not available for this build.';

/**
 * The Linux packages that tauri-plugin-updater can replace in place: it runs the package
 * manager for a deb or rpm, and rewrites an AppImage. A Linux binary that no bundler
 * stamped has no bundle type, and the updater would treat it as an AppImage and rewrite
 * the running binary. The set is the updater's own list of Linux bundle types, so it is
 * fixed, not data.
 */
const UPDATABLE_LINUX_BUNDLES: ReadonlySet<BundleType> = new Set<BundleType>(['deb', 'rpm', 'appimage']);

/**
 * Whether a build can install an update. Only Linux needs the bundle type: the Windows
 * updater picks the installer from the downloaded file, and macOS replaces the app bundle,
 * so a binary with no bundle type there still updates.
 */
export function bundleCanInstallUpdate(bundleType: BundleType | null, onLinux: boolean): boolean {
  return onLinux ? bundleType !== null && UPDATABLE_LINUX_BUNDLES.has(bundleType) : true;
}

/**
 * The one gate for updates. The launch check, the manual check and the Settings card all
 * ask it, because no other module imports the updater plugin.
 */
export async function canInstallUpdates(): Promise<boolean> {
  return bundleCanInstallUpdate(await getBundleType(), isLinuxRuntime());
}
