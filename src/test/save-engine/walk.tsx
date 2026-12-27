/** Opens the Save screen of an invented computer, with an engine that answers for it. */

import { onTestFinished, vi } from 'vitest';
import { SaveFlow, type CaptureResult } from '@/components/app/intent/save-flow';
import { EngineEnvelopeError } from '@/lib/engine-envelope-error';
import { saveProps } from '../save-flow';
import { settled } from '../save-page';
import { cleanup, renderWithProviders } from '../test-utils';
import { RECORDED } from './recorded';
import { Refusal, standIn, type Answer, type Computer } from './stand-in';

export type Engine = (computer: Computer, exclude: readonly string[]) => Answer;

const inOrder = (one: unknown): string => JSON.stringify(one, (_, value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value));
const requestOf = (computer: Computer, exclude: readonly string[]) => inOrder([computer, [...exclude].sort()]);
const byRequest = new Map(RECORDED.map((one) => [requestOf(one.computer, one.exclude), one]));

/** Gives what the real engine answered. A request that was not recorded fails the test. */
export const recorded: Engine = (computer, exclude) => {
  const one = byRequest.get(requestOf(computer, exclude));
  if (!one) throw new Error(`No recorded answer for --exclude ${exclude.join(',') || '(nothing)'} on ${JSON.stringify(computer)}`);
  if (one.error !== undefined) throw new Refusal(one.error as Refusal['code']);
  return one.answer;
};
export { standIn };

export interface Walk {
  /** The computer from now on. */
  change: (computer: Computer) => void;
  /** What the screen sent with `--exclude`, in the order of its runs. */
  sent: Array<readonly string[]>;
  /** What the engine answered last. */
  answer: () => Answer | undefined;
  /** What the last file has: the answer that wrote it. */
  file: () => Answer | undefined;
}

export async function openOn(first: Computer, engine: Engine = recorded): Promise<Walk> {
  let computer = first;
  let answer: Answer | undefined;
  let file: Answer | undefined;
  /** Each run of the engine writes a file of its own. */
  const written = new Map<string, Answer>();
  const sent: Walk['sent'] = [];
  // Save waits a little after a look, so that the package manager is free again.
  let ahead = 0;
  const now = Date.now.bind(Date);
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => now() + (ahead += 10_000));
  onTestFinished(() => clock.mockRestore());

  const ask = (exclude: readonly string[] = []): Promise<CaptureResult> => {
    sent.push(exclude);
    try {
      answer = engine(computer, exclude);
      const outputPath = `/cache/capture-${sent.length}.endstate`;
      written.set(outputPath, answer);
      return Promise.resolve({ ...answer, outputPath, outputFormat: 'zip', draftText: '{}' });
    } catch (failure) {
      return Promise.reject(failure instanceof Refusal ? new EngineEnvelopeError({ code: failure.code, message: failure.code }) : failure);
    }
  };
  cleanup();
  renderWithProviders(
    <SaveFlow
      {...saveProps({
        folder: 'Documents', onStartCapture: () => ask(), onCaptureWithout: ask,
        onSaveToFile: ({ outputPath }) => { file = written.get(outputPath!); return Promise.resolve({ saved: true, path: '/documents/example.endstate', onThisDisk: true }); },
      })}
    />,
  );
  await settled();
  return { change: (next) => { computer = next; }, sent, answer: () => answer, file: () => file };
}
