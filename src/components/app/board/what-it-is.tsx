import type { AppLook } from '@/lib/app-look';

/** One line that says what an app is. The words of a package are shown as such. */
export function WhatItIs({ description, fromPackage }: Pick<AppLook, 'description' | 'fromPackage'>) {
  return description ? (
    <p className="mt-3.5 break-words text-[14px] leading-snug text-muted-foreground">
      {description}{fromPackage && <span className="mt-1 block text-[12px]">From its package</span>}
    </p>
  ) : null;
}
