/** The engine's own examples of its contract for updates and saves, for the tests. Every app in them is invented. */

export interface SampleStep {
  name: string;
  /** The words after `endstate`. */
  args: string[];
  from?: { updates: Array<Record<string, unknown>> };
  events: unknown[];
  answer: { success: boolean; data: any; error: any };
}

interface Sample {
  steps: Array<{ command: string; from?: SampleStep['from']; events?: unknown[]; answer: SampleStep['answer'] }>;
}

const samples = import.meta.glob<Sample>('./contract-samples/*.json', { eager: true, import: 'default' });

export const contractSteps: SampleStep[] = Object.entries(samples).flatMap(([file, { steps }]) =>
  steps.map(({ command, from, events = [], answer }, i) => ({
    name: `${file.split('/').pop()!.replace('.json', '')}, step ${i + 1}`,
    args: command.split(' ').slice(1), from, events, answer,
  })));

/** The steps of one command, such as `install-updates` or `saves list`. */
export const stepsOf = (command: string): SampleStep[] => contractSteps.filter((step) => step.args.join(' ').startsWith(command));
