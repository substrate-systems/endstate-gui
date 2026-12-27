/**
 * The question before Endstate closes or restarts while it changes this computer. Whoever asks gets the answer as a
 * promise, and staying is the usual choice.
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { computerState, useComputerState } from '@/lib/computer-state';
import { isTauriRuntime } from '@/lib/tauri-bridge';

type Way = 'close' | 'restart';
interface Question {
  way: Way;
  promise: Promise<boolean>;
  answer: (leave: boolean) => void;
}

const WORDS: Record<Way, { now: string; leave: string }> = {
  close: { now: 'If you close Endstate now', leave: 'Close anyway' },
  restart: { now: 'If Endstate restarts now', leave: 'Restart anyway' },
};

let question: Question | null = null;
const listeners = new Set<() => void>();
function ask(next: Question | null) {
  question = next;
  for (const listener of [...listeners]) listener();
}

/** Whether Endstate may close or restart now. It asks only while a run changes this computer. */
export function mayLeave(way: Way): Promise<boolean> {
  if (computerState().changing === 0) return Promise.resolve(true);
  if (!question) {
    let answer!: (leave: boolean) => void;
    const promise = new Promise<boolean>((resolve) => { answer = (leave) => { ask(null); resolve(leave); }; });
    ask({ way, promise, answer });
  }
  return question!.promise;
}

async function onClose(event: { preventDefault: () => void }) {
  // Without this the window goes at once. The app ends below, when the person wants it.
  event.preventDefault();
  if (!await mayLeave('close')) return;
  const { exit } = await import('@tauri-apps/plugin-process');
  await exit(0);
}

export function LeaveGuard() {
  const asked = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => question);
  const isAtWork = useComputerState().changing > 0;
  const stay = useRef<HTMLButtonElement>(null);

  // Only while a run is at work does the window ask the app before it closes. So a page that hangs at another time still closes.
  useEffect(() => {
    if (!isAtWork || !isTauriRuntime()) return;
    const off = import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().onCloseRequested(onClose));
    off.catch((err) => console.warn('The window cannot ask before it closes:', err));
    return () => { off.then((stop) => stop(), () => {}); };
  }, [isAtWork]);

  // The run came to its end while the question stood there. The person sees what became of it.
  useEffect(() => { if (!isAtWork) question?.answer(false); }, [isAtWork]);

  const words = asked && WORDS[asked.way];
  return (
    <Dialog open={!!asked} onOpenChange={(open) => { if (!open) asked?.answer(false); }}>
      {words && (
        <DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); stay.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>Endstate is still at work</DialogTitle>
            <DialogDescription>{words.now}, an app or a setting on this computer can stay half done.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => asked.answer(true)}>{words.leave}</Button>
            <Button ref={stay} onClick={() => asked.answer(false)}>Keep it open</Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
