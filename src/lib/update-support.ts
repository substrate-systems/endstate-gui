import { canReplaceAppImage, getBundleType, isLinuxRuntime, type BundleType } from './tauri-bridge';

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
 * What each Linux package can do. A deb and an rpm belong to the system: the person installs the
 * new version with the system's own installer, which asks for the administrator password itself.
 * Endstate never starts that install. An AppImage is one file of the person's own, so the updater
 * replaces it. A Linux binary that no bundler stamped has no bundle type, and the updater would
 * treat it as an AppImage and rewrite the running binary. The table is the updater's own list of
 * Linux bundle types, so it is fixed, not data.
 */
const LINUX_UPDATE_SUPPORT: Partial<Record<BundleType, UpdateSupport>> = {
  deb: 'download',
  appimage: 'install',
  rpm: 'download',
};

/**
 * The one gate for updates. The launch check, the manual check and the Settings card all
 * ask it, because no other module imports the updater plugin.
 *
 * Only Linux needs the bundle type: the Windows updater picks the installer from the
 * downloaded file, and macOS replaces the app bundle, so a binary with no bundle type
 * there still updates.
 */
export async function updateSupport(): Promise<UpdateSupport> {
  const bundleType = await getBundleType();
  if (!isLinuxRuntime()) return 'install';
  const support = (bundleType && LINUX_UPDATE_SUPPORT[bundleType]) || 'none';
  // An AppImage in a folder that the person cannot write, or that others can write too, is not
  // replaced there: the person takes the new one from the release page.
  if (support === 'install' && !(await canReplaceAppImage())) return 'download';
  return support;
}
