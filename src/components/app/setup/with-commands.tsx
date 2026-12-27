import { Fragment } from 'react';
import { messageParts } from '@/lib/backend-setup';

/** A sentence of the engine, with a command that stands between backticks in it set as code. */
export function WithCommands({ text }: { text: string }) {
  return <>{messageParts(text).map((part, at) => (part.command ? <code key={at} className="font-mono text-[13px]">{part.text}</code> : <Fragment key={at}>{part.text}</Fragment>))}</>;
}
