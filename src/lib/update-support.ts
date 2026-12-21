import { getBundleType, isLinuxRuntime, type BundleType } from './tauri-bridge';

/** Where a person downloads the installers by hand when an update cannot install itself. */
export const RELEASES_URL = 'https://github.com/substrate-systems/endstate-gui/releases/latest';

/** The one line that says a build cannot update itself, for the Settings card and a manual check. */
export const UPDATES_UNAVAILABLE = 'Updates are not available for this build.';

/**
 * What an update can do for a build: `install` replaces the running build in place and restarts,
 * `download` only tells the person that a newer version exists and opens the release page,
 * and `none` neither checks nor offers anything.
 */
export type UpdateSupport = 'install' | 'download' | 'none';

/**
 * The Linux packages that tauri-plugin-updater can replace in place: it runs the package
 * manager for a deb and rewrites an AppImage. The release's rpm is unsigned, and Fedora's RPM
 * refuses the plain `rpm -U` that the updater runs on an unsigned package, so an rpm install
 * learns of an update but takes it from the release page until the rpm is signed.
 * A Linux binary that no bundler stamped has no bundle type, and the updater would treat it
 * as an AppImage and rewrite the running binary. The table is the updater's own list of Linux
 * bundle types, so it is fixed, not data.
 */
const LINUX_UPDATE_SUPPORT: Partial<Record<BundleType, UpdateSupport>> = {
  deb: 'install',
  appimage: 'install',
  rpm: 'download',
};

/**
 * Only Linux needs the bundle type: the Windows updater picks the installer from the
 * downloaded file, and macOS replaces the app bundle, so a binary with no bundle type
 * there still updates.
 */
export function updateSupportFor(bundleType: BundleType | null, onLinux: boolean): UpdateSupport {
  if (!onLinux) return 'install';
  return (bundleType && LINUX_UPDATE_SUPPORT[bundleType]) || 'none';
}

/**
 * The one gate for updates. The launch check, the manual check and the Settings card all
 * ask it, because no other module imports the updater plugin.
 */
export async function updateSupport(): Promise<UpdateSupport> {
  return updateSupportFor(await getBundleType(), isLinuxRuntime());
}
