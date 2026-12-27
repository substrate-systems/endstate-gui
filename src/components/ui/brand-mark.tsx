import markUrl from '../../../assets/brand/mark-sidebar.svg?url';
import darkMarkUrl from '../../../assets/brand/mark-sidebar-dark.svg?url';
import { cn } from '@/lib/utils';

/** The mark of Endstate beside its name: the light one on dark colours, and the dark one on light colours. */
export function BrandMark({ className }: { className: string }) {
  return (
    <>
      <img src={markUrl} className={cn(className, '[.light_&]:hidden')} alt="" aria-hidden="true" />
      <img src={darkMarkUrl} className={cn(className, 'hidden [.light_&]:block')} alt="" aria-hidden="true" />
    </>
  );
}
