import { cn } from '@/lib/utils';

/** The ring that says that Endstate works. With reduced motion it turns slowly. */
export const WorkRing = ({ className }: { className?: string }) => (
  <span aria-hidden="true" className={cn('block h-5 w-5 shrink-0 animate-[spin_.8s_linear_infinite] rounded-full border-[2.5px] border-tone/25 border-t-tone motion-reduce:animate-[spin_2.4s_linear_infinite]', className)} />
);
