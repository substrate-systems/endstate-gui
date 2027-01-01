/**
 * The question before Endstate closes while it changes this computer, or while a page has a recovery key that nobody kept yet.
 * Staying is the usual choice.
 */

import { useEffect, useSyncExternalStore } from 'react';
import { GoButton, SideButton } from '@/components/app/board/parts';
import { Question } from '@/components/app/board/question';
import { computerState, useComputerState } from '@/lib/computer-state';
import { isPageHeld, usePageHeld } from '@/lib/page-hold';
import { isTauriRuntime } from '@/lib/tauri-bridge';

interface Asked {
  promise: Promise<boolean>;
  answer: (leave: boolean) => void;
}

let question: Asked | null = null;
const listeners = new Set<() => void>();
function ask(next: Asked | null) {
  question = next;
  for (const listener of [...listeners]) listener();
}

/** Whether Endstate may close now. It asks only while a run changes this computer, or while a page is held. */
export function mayLeave(): Promise<boolean> {
  if (computerState().changing === 0 && !isPageHeld()) return Promise.resolve(true);
  if (!question) {
    let answer!: (leave: boolean) => void;
    const promise = new Promise<boolean>((resolve) => { answer = (leave) => { ask(null); resolve(leave); }; });
    ask({ promise, answer });
  }
  return question!.promise;
}

/** A page with a recovery key comes over everything, also over a question that stands. The person stays, and the next close asks on top of it. */
export const stayOpen = (): void => question?.answer(false);

async function onClose(event: { preventDefault: () => void }) {
  // Without this the window goes at once. The app ends below, when the person wants it.
  event.preventDefault();
  if (!await mayLeave()) return;
  const { exit } = await import('@tauri-apps/plugin-process');
  await exit(0);
}

/** `tone` is the colour of the page that is at work. */
export function LeaveGuard({ tone }: { tone?: string }) {
  const asked = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => question);
  const isAtWork = useComputerState().changing > 0;
  const held = usePageHeld();
  const mustAsk = isAtWork || held !== null;

  // Only then does the window ask the app before it closes. So a page that hangs at another time still closes.
  useEffect(() => {
    if (!mustAsk || !isTauriRuntime()) return;
    const off = import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().onCloseRequested(onClose));
    off.catch((err) => console.warn('The window cannot ask before it closes:', err));
    return () => { off.then((stop) => stop(), () => {}); };
  }, [mustAsk]);

  // The run came to its end, or the key is kept, while the question stood there. The person sees what became of it.
  useEffect(() => { if (!mustAsk) question?.answer(false); }, [mustAsk]);

  if (!asked) return null;
  const [title, text] = isAtWork ? ['Endstate is still at work', 'If you close it now, an app or a setting can stay half done.']
    : held === 'account' ? ['Your account is being made', 'You get a recovery key next. Keep Endstate open until you have it.']
    : ['Your recovery key is not kept yet', 'When you lose your password, only this key opens your online saves. Keep it in two ways before you close Endstate.'];
  return (
    <Question open onClose={() => asked.answer(false)} title={title} text={text} className={tone}>
      <GoButton onClick={() => asked.answer(false)}>Keep it open</GoButton>
      <SideButton onClick={() => asked.answer(true)}>Close anyway</SideButton>
    </Question>
  );
}
