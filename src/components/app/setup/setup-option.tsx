import { useId } from 'react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { quotedName } from '@/lib/setup-text';
import { cn } from '@/lib/utils';
import { Picture } from '../board/picture';
import { LEAVE_OUT, type SetupChoice, type SetupOption } from './rows';
import { WithCommands } from './with-commands';

export const optionTitle = (option: SetupOption): string => (option.licence ? 'Accept the licence and install' : option.name);

const hasFacts = ({ what, lose, need, todo, risk, licence }: SetupOption) => !!(licence || what || lose || need || todo || risk);
/** The engine's whole note, for the option in view. Without facts it stands with each option already. */
export const noteOf = (option: SetupOption | undefined): string | undefined => (option && hasFacts(option) ? option.note : undefined);

const NEED = 'It needs the administrator password. You install it yourself, and Endstate shows you how.';

/** What a person gets and gives up with an option, as the engine says it. */
export function OptionFacts({ option, className }: { option: SetupOption; className?: string }) {
  const facts: Array<[string, string | undefined]> = [
    ['', option.licence ? 'You accept its maker’s licence' : hasFacts(option) ? option.what : option.note],
    ['You lose', option.lose], ['It needs', option.need], ['', option.administrator ? NEED : undefined], ['You do', option.todo], ['Risk', option.risk],
  ];
  return (
    <>
      {option.here && <span className={cn('block text-foreground', className)}>Already here</span>}
      {facts.map(([label, text], at) => text && (
        <span key={at} className={cn('block whitespace-pre-line break-words', className)}>{label && <span className="text-foreground/80">{label}: </span>}<WithCommands text={text} /></span>
      ))}
    </>
  );
}

/** Every option of an app and "Leave it out". Nothing is chosen before the person does it. */
export function SetupOptions({ name, choice, busy, onChoose }: { name: string; choice: SetupChoice; /** No answer counts now. */ busy?: boolean; onChoose?: (id: string) => void }) {
  const id = useId();
  const options: SetupOption[] = [...choice.options, { id: LEAVE_OUT, name: 'Leave it out' }];
  const note = noteOf(choice.options.find((option) => option.id === choice.chosen));
  return (
    <>
      <RadioGroup
        aria-label={`What to do with ${quotedName(name)}`}
        value={choice.chosen === null ? undefined : `=${choice.chosen}`}
        onValueChange={(value) => onChoose?.(value.slice(1))}
        disabled={!onChoose}
        aria-disabled={busy || undefined}
        // One column that never grows with a long word, so that nothing is cut at the edge of the card.
        className="grid-cols-1 gap-1.5 aria-disabled:opacity-60"
      >
        {options.map((option, index) => (
          <label key={option.id} className={cn('flex cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 transition-colors hover:bg-foreground/[0.05]', choice.chosen === option.id && 'border-tone bg-tone/10')}>
            {option.id !== LEAVE_OUT && <Picture item={{ name: option.name, icon: option.icon, look: 'plain' }} size={34} />}
            <span className={cn('min-w-0 flex-1 text-[13px] leading-snug', choice.chosen === option.id ? 'text-foreground/80' : 'text-muted-foreground')}>
              <span id={`${id}-${index}`} className="block break-words text-[15px] font-medium text-foreground">{optionTitle(option)}</span>
              <span id={`${id}-${index}-more`} className="block"><OptionFacts option={option} /></span>
            </span>
            <RadioGroupItem value={`=${option.id}`} aria-labelledby={`${id}-${index}`} aria-describedby={`${id}-${index}-more`} className="h-[18px] w-[18px] shrink-0 border-muted-foreground text-tone data-[state=checked]:border-tone" />
          </label>
        ))}
      </RadioGroup>
      {note && <p className="mt-2.5 whitespace-pre-line break-words text-[13px] text-muted-foreground"><WithCommands text={note} /></p>}
    </>
  );
}
