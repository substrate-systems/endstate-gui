import { ownUpdateLine, useOwnUpdate } from '@/lib/own-update';
import { FactLine } from './board/fact-line';

/**
 * How far the new version of Endstate is, after the person said yes to it on the start screen or in the settings. It is a
 * line at the foot of every other screen, because Endstate restarts at the end of it, wherever the person is by then.
 */
export function OwnUpdateFoot() {
  const own = useOwnUpdate();
  if (!own || own.update.at === 'found') return null;
  const { text, warns, press } = ownUpdateLine(own.update);
  return (
    <p role="status" data-testid="own-update-foot" className="shrink-0 border-t border-border bg-panel px-4 py-2 text-center text-[15px] leading-6 text-muted-foreground">
      <FactLine text={text} warns={warns} act={press ? { label: press, onPress: own.onPress } : undefined} />
    </p>
  );
}
