import { useRef, useState } from 'react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { GoButton } from '@/components/app/board/parts';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { copyText } from '@/lib/clipboard';
import { RowButton, SettingRow } from './setting-rows';

/** The person reads the whole report before it is copied. Endstate sends nothing by itself. */
export function ReportRow({ report }: { report: () => string }) {
  const [text, setText] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const copy = () => void copyText(text!).then(() => setCopied('yes'), () => setCopied('no'));
  return (
    <SettingRow title="Something not working?" says="Copy a report to send us. You see what is in it first">
      <RowButton ref={button} aria-haspopup="dialog" onClick={() => { setCopied(null); setText(report()); }}>Make a report</RowButton>
      <AnchoredDialog open={text !== null} onClose={() => setText(null)} anchor={() => button.current} side="above" className="tone-history w-[520px] p-5">
        <DialogTitle className="pr-8 text-xl font-semibold leading-tight tracking-normal">Your report</DialogTitle>
        <DialogDescription className="mt-0.5 text-[13.5px] text-muted-foreground">This is all that is in it</DialogDescription>
        {/* A long report scrolls, also with the keyboard. */}
        <pre tabIndex={0} aria-label="The report" className="mt-4 max-h-[300px] select-text overflow-auto whitespace-pre-wrap rounded-xl border border-foreground/[0.14] bg-background p-3.5 text-[12.5px] leading-relaxed outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring">{text}</pre>
        <GoButton className="mt-4 h-11 bg-foreground text-background hover:bg-foreground/90 lg:h-11" onClick={copy}>{copied === 'yes' ? 'Copied' : 'Copy the report'}</GoButton>
        <span role="status" className="ml-3 text-[13.5px] text-status-warning">{copied === 'no' && 'It could not be copied. Mark the text and copy it yourself'}</span>
      </AnchoredDialog>
    </SettingRow>
  );
}
