import type { DiscoveredProfile } from '@/file-discovery';

export function profilePathKey(path: string): string {
  const windowsPath = !path.startsWith('/') && (path.includes('\\') || /^[a-z]:\//i.test(path));
  if (!windowsPath) return path.replace(/\/+$/, '');
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '');
  return normalized.toLowerCase();
}

/** Resolve the exact manifest path committed by an import command. */
export function findImportedProfile(
  profiles: DiscoveredProfile[],
  importedPath: string,
): DiscoveredProfile | null {
  const target = profilePathKey(importedPath);
  if (!target) return null;

  return profiles.find((profile) => {
    const profilePath = profilePathKey(profile.path);
    return profilePath === target;
  }) ?? null;
}
