import type { Answer, Computer } from './stand-in';
import answers from '../engine-answers/capture.json';

/** A request to the real engine on an invented computer, and what it answered. */
export type Recorded = { computer: Computer; exclude: string[] } & ({ answer: Answer; error?: undefined } | { answer?: undefined; error: string });

export const RECORDED = answers as unknown as Recorded[];
