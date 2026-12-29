/**
 * How much of a run is done. The full part is what the engine has finished, and nothing else. The part of the app at
 * work breathes, because nobody knows how far that one is. The words above it say the same, so a screen reader hears it once.
 */
export function ProgressLine({ done, total, isAtWork }: { done: number; total: number; isAtWork: boolean }) {
  const MOVES = 'absolute inset-0 origin-left bg-tone transition-transform duration-state ease-soft motion-reduce:transition-none';
  return (
    <span aria-hidden="true" data-testid="run-line" className="relative block h-1 w-full max-w-[360px] overflow-hidden rounded-full bg-tone/15">
      {isAtWork && <span className="absolute inset-0 animate-breathe motion-reduce:animate-none motion-reduce:opacity-40"><span className={MOVES} style={{ transform: `translateX(${(done / total) * 100}%) scaleX(${1 / total})` }} /></span>}
      <span data-done className={MOVES} style={{ transform: `scaleX(${done / total})` }} />
    </span>
  );
}
