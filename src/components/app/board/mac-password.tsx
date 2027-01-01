import { KeyRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LeftRows } from './left-for-you';

/** Says who asks for the password of a Mac, before macOS does. The window itself is the one of macOS, and Endstate cannot see whether it is there. */
export const MacPassword = ({ title = 'Homebrew may ask for the password of this Mac', says, isBare = false }: { title?: string; says: string; /** In a frame that has lines of its own. */ isBare?: boolean }) => (
  <LeftRows
    className={cn('w-full text-left', isBare ? '!py-0 [&>li]:border-b-0' : 'mx-auto mt-3 max-w-[600px] border-t border-border')}
    things={[{
      key: 'mac-password', name: title, says,
      picture: <span className="tone-save flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-tone/25"><KeyRound className="h-[18px] w-[18px]" aria-hidden="true" /></span>,
    }]}
  />
);
