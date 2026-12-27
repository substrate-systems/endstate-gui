import { Button } from '@/components/ui/button';

/** That the file of the person is older than the save on this computer, with the way to a new file. */
export function OnlyHere({ line, onSave, className }: { line: string; onSave: () => void; className?: string }) {
  return (
    <p data-testid="only-here" className={className}>
      {line}.{' '}
      <Button variant="link" size="inline" className="font-medium text-manage" onClick={onSave}>Save this computer</Button>
    </p>
  );
}
