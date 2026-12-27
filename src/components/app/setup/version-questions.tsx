import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { AskedVersion } from '@/lib/saved-versions';

/** The value of a field that a person sets back. The engine writes every ID itself, and none is this word. */
const NONE = 'none';

/** One field for each choice between saved versions, below the name of the settings. */
export function VersionQuestions({ name, asked, busy, onChoose }: {
  /** The name of the settings, for a screen reader. */
  name: string;
  asked: readonly AskedVersion[];
  busy: boolean;
  onChoose: (question: AskedVersion, optionId?: string) => void;
}) {
  return (
    <div className="mb-1 ml-[26px] mt-1.5 space-y-2">
      {asked.map((question) => (
        <div key={question.folder ?? NONE} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">{question.ask}</span>
          <Select
            // Empty and not absent, so that a choice that does not count is not shown either.
            value={question.chosen ?? ''}
            // It stays in reach while the engine looks again, so that a keyboard does not lose its place.
            onValueChange={(value) => { if (!busy && value) onChoose(question, value === NONE ? undefined : value); }}
          >
            <SelectTrigger aria-label={`${name}: ${question.ask}`} className="h-8 w-auto min-w-[10rem] max-w-full gap-2 text-[13px]">
              <SelectValue placeholder="Choose a version" />
            </SelectTrigger>
            <SelectContent>
              {question.options.map((option) => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}
              {question.startsEmpty && question.chosen && <SelectItem value={NONE}>None of them</SelectItem>}
            </SelectContent>
          </Select>
        </div>
      ))}
    </div>
  );
}
