import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Pill } from '@/components/ui/pill';

/** Whether a scrolling area has more below its lower edge. `measure` belongs to its scroll event. */
export function useMoreBelow(scroller: HTMLElement | null): { more: boolean; measure: () => void } {
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    if (scroller) setMore(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 8);
  }, [scroller]);
  useLayoutEffect(measure);
  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);
  return { more, measure };
}

/** Says that there is more, and leads to it. It stands on the lower edge of its area. */
export function MoreBelow({ onClick }: { onClick: () => void }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-gradient-to-t from-background to-transparent pb-3">
      <Pill
        onClick={onClick}
        className="pointer-events-auto h-[30px] border-manage/60 bg-popover px-3.5 text-[13px] font-medium text-popover-foreground hover:bg-secondary"
      >
        More below
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </Pill>
    </div>
  );
}
