/**
 * SaveFlow - look for the apps, let the person leave things out, save one file (ADR-001).
 *
 * The scan writes the file; Save copies it. No in-GUI capture history: the result lives as long as the screen.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Cloud, HardDrive, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { AppEvent } from '@/lib/apply-utils';
import { PACKED_AFTER, useAppsSoFar, useOneByOne, type FoundApp } from '@/lib/apps-so-far';
import { whileWorkChanges } from '@/lib/computer-state';
import { EngineEnvelopeError } from '@/lib/engine-envelope-error';
import { rememberApps } from '@/lib/known-apps';
import { DEFAULT_BUNDLE_EXTENSION } from '@/lib/profile-extensions';
import { accept, compare, forget, newest, nextLook, NOTHING_SEEN, put, tableOf, withKept, type LeftOut, type Seen, type Table } from '@/lib/save-choices';
import { isSure, namesOf, whatIsKnown, type KnownSave, type SavedTo } from '@/lib/save-known';
import { exact, foundAllApps, lacksOf, packageOf } from '@/lib/save-model';
import { seenBefore } from '@/lib/manage-model';
import { formatCount } from '@/lib/pluralize';
import { cleanName, firstName, freeName, nameProblem } from '@/lib/save-name';
import { joinPhrases } from '@/lib/settings-kind';
import { motionAllowed } from '@/lib/motion';
import { saveFailure, type SaveFailure } from '@/lib/save-failure';
import { oneLine } from '@/lib/setup-text';
import type { CaptureStage } from '@/lib/streaming-events';
import { useOneRun } from '@/lib/use-one-run';
import type { EndstateCaptureData, SubscriptionStatus } from '@/types';
import { FlowBar } from '../board/flow-bar';
import { GoButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Column } from '../board/room';
import { holdsOf, isPacked, SaveBoard } from '../save/save-board';
import { SaveBox } from '../save/save-box';
import { linesOf, SaveLines } from '../save/save-lines';
import { SavePlaceRow, type CloudPlace, type SavePlace } from '../save/save-place';
import { SaveReceipt } from '../save/save-receipt';
import type { SaveSwitch } from '../manage/daily-panel';
import { CaptureProgress } from './capture-progress';

type Phase = 'idle' | 'scanning' | 'scan-failed' | 'ready' | 'saving' | 'not-saved' | 'saved';

/** The whole answer of the engine. `outputPath` is the file that it wrote, and Save copies it. */
export interface CaptureResult extends EndstateCaptureData {
  /** The person left something out: this is not the whole computer. */
  partial?: boolean;
  draftText: string;
}

export interface SaveTarget {
  /** With its ending. */
  fileName: string;
  place: Exclude<SavePlace, 'cloud'>;
}

export interface SaveOutcome {
  saved: boolean;
  path?: string;
  /** The app knows that this path is on the own disk of this computer. */
  onThisDisk?: boolean;
  /** The file is saved, and something after it failed. One sentence for the receipt. */
  problem?: string;
}

interface CloudInvitationConditions {
  /** Persisted ISO timestamp of the single prior presentation, or null. */
  cloudInvitationShownAt: string | null;
  /** Persisted: the user has already answered the invitation. */
  cloudInvitationDismissed: boolean;
  endstateCloudAvailable: boolean;
  cloudInvitationManagedAccountSeen: boolean;
  hostedBackupSignedIn: boolean;
  /** The one-time auto-backup consent dialog is open, or still owed. */
  autoBackupConsentPending: boolean;
}

/**
 * Eligibility for the one-time post-capture Endstate Cloud invitation.
 *
 * Deliberately narrow: this is an invitation, not a nag (PRINCIPLES.md §1 —
 * "There will never be a nag screen"). It is offered at most once, only after a
 * capture the user actually saved, only when the engine identifies the managed
 * service and no managed account has been seen, and never alongside the
 * auto-backup consent dialog.
 * The caller additionally restricts it to the `saved` phase, so a failed,
 * cancelled, or unsaved capture can never reach here.
 *
 * Missing or unknown capability is deliberately ineligible. The GUI does not
 * infer a provider from an issuer URL; the engine owns that normalization.
 */
function isCloudInvitationEligible(c: CloudInvitationConditions): boolean {
  if (c.cloudInvitationShownAt !== null) return false;
  if (c.cloudInvitationDismissed) return false;
  if (!c.endstateCloudAvailable) return false;
  if (c.cloudInvitationManagedAccountSeen) return false;
  if (c.hostedBackupSignedIn) return false;
  // Never two prompts from one capture.
  if (c.autoBackupConsentPending) return false;
  return true;
}

export interface SaveFlowProps {
  /** The person is on this screen. The first look starts then. */
  open: boolean;
  /** Goes up each time the person asks for a new save elsewhere. What this screen still holds, a look or a receipt, is from before that. */
  asked?: number;
  onBack: () => void;
  /** Settings and the command palette, for the bar. */
  tools?: ReactNode;
  /** Opens what changed on this computer. Absent when the engine keeps no history. */
  onHistory?: () => void;
  /** An error of the app itself, above the flow. */
  banner?: ReactNode;
  engineConnected: boolean;
  /** Why this engine cannot save, and what to update. No look starts while it is there. */
  engineProblem?: string | null;
  isRunning: boolean;
  captureStage: CaptureStage | null;
  /** What the engine waits for before it looks or saves. */
  waitsFor?: string | null;
  liveAppEvents: AppEvent[];
  onStartCapture: () => Promise<CaptureResult>;
  /** Runs the capture again without these ids. */
  onCaptureWithout: (ids: readonly string[], withoutKept: readonly string[]) => Promise<CaptureResult>;
  /** The folder of Endstate in words. */
  folder?: string | null;
  /** False in a browser, which decides the folder itself. */
  choosesFolder?: boolean;
  /** Whether a file with this name is in the folder of Endstate. */
  onIsTaken?: (fileName: string) => Promise<boolean>;
  onSaveToFile: (result: CaptureResult, target: SaveTarget) => Promise<SaveOutcome>;
  onOpenSavedFolder?: (savedPath: string) => void | Promise<void>;
  /** Reports that the current capture has a durable saved copy. */
  onSaved?: (savedPath?: string) => void;
  /** Called when the flow lets go of its result (look again, leave). */
  onFlowReset?: () => void;
  /**
   * Sends the captured file to the online backup. False when the person stopped it. The parent gives it
   * only to a person who is signed in and may use the service.
   */
  onPushToHostedBackup?: (capturedPath: string) => Promise<boolean>;
  /** Hosted-backup capability gate. */
  hostedBackupSupported?: boolean;
  /** Engine-owned identity of the configured backup provider. */
  hostedBackupProviderKind?: 'endstate-cloud' | 'self-hosted' | 'unknown';
  /** Whether the user is signed in to Hosted Backup. */
  hostedBackupSignedIn?: boolean;
  /** Current subscription status, if known. */
  hostedBackupSubscriptionStatus?: SubscriptionStatus;
  /** Routes to the Backup pane. */
  onOpenHostedBackup?: () => void;
  /** The daily check that adds to the last save. Null when this engine has none. */
  dailySave?: SaveSwitch | null;
  /** Automatic-backup status for the receipt. 'idle' renders nothing. */
  autoBackupState?: 'idle' | 'backing-up' | 'backed-up' | 'paused';
  /** Persisted ISO timestamp of the single post-capture Endstate Cloud invitation, or null. */
  cloudInvitationShownAt?: string | null;
  /** Persisted: the user already answered the invitation — never offer again. */
  cloudInvitationDismissed?: boolean;
  /** Positive engine capability result; absent or unknown is ineligible. */
  endstateCloudAvailable?: boolean;
  /** Durable evidence that this device has already used managed Endstate Cloud. */
  cloudInvitationManagedAccountSeen?: boolean;
  /**
   * True while the one-time auto-backup consent dialog is open or still owed for this save.
   * Suppresses the invitation so one save never produces two prompts.
   */
  autoBackupConsentPending?: boolean;
  /**
   * Record-before-present: called synchronously, before the invitation card
   * renders, so the parent can persist `cloudInvitationShownAt`. A crash during
   * presentation therefore cannot turn this into a recurring prompt.
   */
  onCloudInvitationShown?: () => boolean;
  /** Called when the user answers the invitation in any way. The parent persists it. */
  onCloudInvitationDismissed?: () => boolean;
}

/** The package manager locks its database for a moment after a look. */
const REST_AFTER_SCAN = 5_000;
const NO_FILE = 'Nothing was written.';
const NOT_READY = 'Not ready';

const messageOf = (error: unknown, fallback: string) => oneLine(error instanceof Error ? error.message : null) || fallback;

/** A bundle has the ending of Endstate. An answer without one is the list alone. */
const endingOf = (result: CaptureResult | null) => (!result || (result.outputFormat === 'zip' && result.outputPath) ? DEFAULT_BUNDLE_EXTENSION : '.jsonc');

/** The apps that the engine has named so far, once each. */
function namedSoFar(events: readonly AppEvent[]): FoundApp[] {
  const found = new Map<string, FoundApp>();
  for (const event of events) {
    if ((event.kind && event.kind !== 'app') || found.has(event.app)) continue;
    found.set(event.app, { key: `app:${exact(`${event.driver}:${event.app}`)}`, ref: event.app, name: oneLine(event.name) || oneLine(event.app) });
  }
  return [...found.values()];
}

/** The apps of an answer, for the next look and for the screens that have no icons of their own. */
const appsOf = ({ rows }: KnownSave) => rows.flatMap(({ kind, excludeId, name, icon, part }) => (kind === 'app' && excludeId ? [{ source: excludeId.slice(0, excludeId.indexOf(':')), ref: packageOf(excludeId), name, icon, part }] : []));

/** Where the name of the file and the button stand later. */
const RoomForPlace = () => <div aria-hidden="true" className="mt-6 h-11 lg:mt-7 lg:h-12" />;

export function SaveFlow({
  open,
  asked = 0,
  onBack,
  tools,
  onHistory,
  banner,
  engineConnected,
  engineProblem = null,
  isRunning,
  captureStage,
  waitsFor,
  liveAppEvents,
  onStartCapture,
  onCaptureWithout,
  folder = null,
  choosesFolder = true,
  onIsTaken,
  onSaveToFile,
  onOpenSavedFolder,
  onSaved,
  onFlowReset,
  onPushToHostedBackup,
  hostedBackupSupported = false,
  hostedBackupProviderKind,
  hostedBackupSignedIn = false,
  hostedBackupSubscriptionStatus,
  onOpenHostedBackup,
  dailySave = null,
  autoBackupState = 'idle',
  cloudInvitationShownAt = null,
  cloudInvitationDismissed = false,
  endstateCloudAvailable = false,
  cloudInvitationManagedAccountSeen = false,
  autoBackupConsentPending = false,
  onCloudInvitationShown,
  onCloudInvitationDismissed,
}: SaveFlowProps) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [leftOut, setLeftOut] = useState<LeftOut>(new Set());
  const [name, setName] = useState('');
  const [place, setPlace] = useState<SavePlace>('folder');
  /** The name that the folder already has, while the person has not said what to do. */
  const [takenName, setTaken] = useState<string | null>(null);
  /** What the screen showed, and what became of the things that the person left out. It outlives a look that fails. */
  const [seen, setSeen] = useState<Seen>(NOTHING_SEEN);
  /** Endstate waits before it asks the package manager again. */
  const [resting, setResting] = useState(false);
  /** The save that a person can look at now: what they chose from, what was written, and where it went. */
  const [receipt, setReceipt] = useState<{ table: Table; held: CaptureResult; to: SavedTo; problem?: string } | null>(null);
  const [error, setError] = useState<SaveFailure | null>(null);
  /** The person came back from a failed save to choose another place. */
  const [asksPlace, setAsksPlace] = useState(false);
  const ending = endingOf(result);
  const oneRun = useOneRun();
  const restsUntil = useRef(0);
  /** Which look an answer belongs to: an answer that comes after a new look is not about it. */
  const look = useRef(0);
  /** The engine wrote the file, so all of its apps are in it. */
  const [isWritten, setWritten] = useState(false);
  /** The person typed the name of the file. */
  const named = useRef(false);

  // ── Invitation ─────────────────────────────────────────────────────────
  /**
   * Session latch for the cloud invitation. Eligibility is evaluated once, at
   * the moment a save succeeds; the persisted `cloudInvitationShownAt` is
   * written at that same moment, so it can no longer be used to decide whether
   * to keep rendering. This latch carries that decision through the render.
   */
  const [cloudInvitationVisible, setCloudInvitationVisible] = useState(false);
  const cloudInvitationRef = useRef<HTMLDivElement>(null);
  /**
   * Spent for the lifetime of this mount, set the moment the invitation is
   * presented. The persisted flags are the durable guard, but they only take
   * effect once the parent has written and propagated them; this makes a second
   * presentation impossible in the meantime — including "Save another copy",
   * which re-enters the save path within the same capture. Deliberately not
   * cleared by a new look: once offered, it is offered.
   */
  const cloudInvitationSpent = useRef(false);
  const cloudInvitationConditionsRef = useRef<CloudInvitationConditions>(null!);
  cloudInvitationConditionsRef.current = {
    cloudInvitationShownAt,
    cloudInvitationDismissed,
    endstateCloudAvailable,
    cloudInvitationManagedAccountSeen,
    hostedBackupSignedIn,
    autoBackupConsentPending,
  };
  const dismissCloudInvitation = useCallback((): boolean => {
    if (onCloudInvitationDismissed?.() !== true) return false;
    setCloudInvitationVisible(false);
    return true;
  }, [onCloudInvitationDismissed]);

  useEffect(() => {
    if (!cloudInvitationVisible) return;
    const dismiss = () => { dismissCloudInvitation(); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    const onPointerDown = (event: PointerEvent) => {
      if (!cloudInvitationRef.current?.contains(event.target as Node)) dismiss();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [cloudInvitationVisible, dismissCloudInvitation]);

  // ── Looking ────────────────────────────────────────────────────────────
  /** A look after a written save is for another save. */
  const choices = () => (receipt ? withKept(leftOut) : leftOut);
  /** Forgets the answer, and keeps what the person chose and typed. */
  const forgetLook = () => {
    look.current++;
    setLeftOut(choices());
    setPhase('idle');
    setResult(null);
    setTaken(null);
    setReceipt(null);
    setError(null);
    setCloudInvitationVisible(false);
  };
  const letGo = () => {
    forgetLook();
    setLeftOut(new Set());
    setSeen(NOTHING_SEEN);
    setPlace('folder');
    named.current = false;
  };

  /** The package manager locks its database for a moment after a look, so the next one waits. */
  const capture = async (run: () => Promise<CaptureResult>) => {
    const rest = restsUntil.current - Date.now();
    if (rest > 0) {
      setResting(true);
      await new Promise((resolve) => setTimeout(resolve, rest));
      setResting(false);
    }
    const rests = () => { restsUntil.current = Date.now() + REST_AFTER_SCAN; };
    try {
      const answer = await run();
      rests();
      const lacking = lacksOf(answer);
      if (lacking) throw new Error(`The answer of this engine has no "${lacking}". Update the engine, then try again`);
      return answer;
    } catch (failure) {
      // An answer of the engine means that it looked.
      if (failure instanceof EngineEnvelopeError) rests();
      throw failure;
    }
  };

  const scan = () => oneRun(async () => {
    const chosen = choices();
    forgetLook();
    setPhase('scanning');
    try {
      const found = await capture(onStartCapture);
      if (!named.current) {
        const first = firstName(new Date());
        // Only a suggestion: Save asks the folder again.
        const free = onIsTaken ? await freeName(first, (candidate) => onIsTaken(candidate + endingOf(found))).catch(() => null) : null;
        setName(free ?? first);
      }
      const kept = nextLook(seen, chosen, found, isSure);
      setLeftOut(kept.leftOut);
      setSeen(kept.seen);
      setResult(found);
      // As in Manage: a look that could not read a place does not replace the last complete one.
      if (foundAllApps(found)) rememberApps(appsOf(whatIsKnown(tableOf(kept.seen, new Set()))));
      setPhase('ready');
    } catch (failure) {
      setError({ title: 'Endstate couldn’t look for your apps', message: messageOf(failure, 'Something went wrong, and no reason was given'), elsewhere: false });
      setPhase('scan-failed');
    }
  });

  // A look that is under way when the person asks began before that too, so it is let go as soon as it ends.
  const answered = useRef(asked);
  useEffect(() => {
    if (answered.current === asked || phase === 'scanning' || phase === 'saving') return;
    answered.current = asked;
    forgetLook();
    // `forgetLook` is new on each render, so it is not in the list.
  }, [asked, phase]);

  // To open the screen is to ask for the look. The latch keeps a second one from starting.
  useEffect(() => {
    if (open && phase === 'idle' && engineConnected && !engineProblem && !isRunning) void scan();
    // `scan` is new on each render and reads only what these say.
  }, [open, phase, engineConnected, engineProblem, isRunning]);

  // The screen stays mounted while the person is elsewhere, so its heading is asked again on return.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && document.activeElement === document.body) root.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [open]);

  // ── Saving ─────────────────────────────────────────────────────────────
  const table = useMemo(() => tableOf(seen, leftOut), [seen, leftOut]);
  const known = useMemo(() => (result ? whatIsKnown(table) : null), [result, table]);
  const partial = table.ids.length > 0;
  // Without the files that it only keeps, a save still has the whole computer. The engine writes it anew all the same.
  const isAsFound = !partial && table.withoutKept.length === 0;
  const heading = known?.contents ? `Save ${known.contents}` : null;
  const cleaned = cleanName(name);
  const cloudName = hostedBackupProviderKind === 'self-hosted' ? 'Your backup server' : hostedBackupProviderKind === 'unknown' ? 'Your backup service' : 'Endstate Cloud';
  const cloud: CloudPlace | null = hostedBackupSupported && onOpenHostedBackup ? {
    name: cloudName,
    missing: onPushToHostedBackup ? null : !hostedBackupSignedIn ? 'Sign in first' : hostedBackupSubscriptionStatus === 'active' ? NOT_READY : 'Needs a subscription',
    onOpen: onOpenHostedBackup,
  } : null;
  const problem = place !== 'cloud' ? nameProblem(cleaned)
    // The place never changes by itself: the person would look for the file where it is not.
    : !onPushToHostedBackup ? `${cloudName} is not ready${!cloud?.missing || cloud.missing === NOT_READY ? '' : `: ${cloud.missing.toLowerCase()}`}. You can choose another place.`
      : partial ? `${cloudName} holds the whole computer. Choose another place, or bring back what you left out.` : null;
  const taken = takenName !== null && takenName === cleaned && place === 'folder';

  /** Where a stopped or failed save leads: to the receipt of an earlier save, else to the apps. */
  const goBack = () => setPhase(receipt ? 'saved' : 'ready');

  const notSaved = (failure: SaveFailure | string, changed = false) => {
    setError(typeof failure === 'string' ? { title: 'Not saved', message: failure, elsewhere: false, changed } : failure);
    setPhase('not-saved');
  };

  /** Writes the file. Only inside the latch of one run. */
  const write = (as: string) => whileWorkChanges('capture', async () => {
    if (!result || !known) return;
    setTaken(null);
    setError(null);
    setAsksPlace(false);
    setWritten(isAsFound);
    setPhase('saving');
    let packedAt = Date.now() + PACKED_AFTER;
    try {
      const held = isAsFound ? result : { ...(await capture(() => onCaptureWithout(table.ids, table.withoutKept))), ...(partial && { partial }) };
      if (!isAsFound) {
        setWritten(true);
        packedAt = Date.now() + PACKED_AFTER;
      }
      const written = compare(table, seen, held);
      const back = namesOf(written.back, known.labels);
      if (back.length > 0) return notSaved(`${joinPhrases(back)} ${back.length === 1 ? 'is' : 'are'} here again, and you left ${back.length === 1 ? 'it' : 'them'} out. ${NO_FILE}`, true);
      let outcome: SaveOutcome;
      if (place === 'cloud') outcome = { saved: !!held.outputPath && await onPushToHostedBackup!(held.outputPath) };
      else outcome = await onSaveToFile(held, { fileName: as + ending, place });
      if (!outcome.saved) return goBack();
      // The file is there. The person sees that all apps went into it.
      if (motionAllowed()) await new Promise((resolve) => setTimeout(resolve, packedAt - Date.now()));
      // RECORD BEFORE PRESENT. The persisted flag is written synchronously,
      // ahead of every state update that could render the card, so a crash
      // mid-presentation leaves the invitation spent rather than pending.
      if (
        !held.partial && place !== 'cloud' && !cloudInvitationSpent.current
        && isCloudInvitationEligible(cloudInvitationConditionsRef.current)
        // Rendering before this durable write succeeds would make a storage
        // failure look like a permanently consumed invitation. Fail closed.
        && onCloudInvitationShown?.() === true
      ) {
        cloudInvitationSpent.current = true;
        setCloudInvitationVisible(true);
      }
      setName(as);
      setReceipt({ table: written.table, held, to: { place, path: outcome.path, onThisDisk: outcome.onThisDisk }, problem: outcome.problem });
      setPhase('saved');
      onSaved?.(outcome.path);
    } catch (failure) {
      // The engine names an id that it no longer finds before it writes anything.
      const changed = !isAsFound && failure instanceof EngineEnvelopeError && failure.code === 'MANIFEST_VALIDATION_ERROR';
      notSaved(changed ? 'The apps on this computer have changed' : saveFailure(failure), changed);
    }
  });

  // Each press starts one run, and its look into the folder is a part of that run.
  const save = () => oneRun(async () => {
    if (problem) return setPhase('ready');
    setError(null);
    if (place === 'folder' && onIsTaken) {
      try {
        if (await onIsTaken(cleaned + ending)) {
          setPhase('ready');
          return setTaken(cleaned);
        }
      } catch {
        return notSaved(`Endstate couldn't look into the folder. ${NO_FILE}`);
      }
    }
    await write(cleaned);
  });
  const replace = () => oneRun(() => write(cleaned));
  const keepBoth = () => oneRun(async () => {
    let free: string | null;
    try {
      free = await freeName(cleaned, async (candidate) => !!onIsTaken && onIsTaken(candidate + ending));
    } catch {
      return notSaved(`Endstate couldn't look into the folder. ${NO_FILE}`);
    }
    if (free === null) return notSaved(`Too many files have this name. Choose another one. ${NO_FILE}`);
    await write(free);
  });

  const leave = () => {
    // The engine has no command that stops a look, so it goes on and is here when the person comes back.
    if (phase !== 'scanning') {
      letGo();
      onFlowReset?.();
    }
    onBack();
  };
  const back = phase === 'saving' ? undefined : () => {
    if (phase === 'not-saved') setPhase('ready');
    else if (phase === 'ready' && receipt) setPhase('saved');
    else leave();
  };
  const lookAgain = () => { onFlowReset?.(); void scan(); };

  const soFar = useAppsSoFar(useMemo(() => (phase === 'scanning' && !resting ? namedSoFar(liveAppEvents) : []), [phase, resting, liveAppEvents]), { all: captureStage === 'settings' || captureStage === 'packaging' });
  const saving = phase === 'saving';
  const goesIn = useMemo(() => {
    if (!saving || !known) return [];
    const all = known.rows.filter(isPacked).map(({ key }) => key);
    if (isWritten) return all;
    const named = new Set(resting ? [] : namedSoFar(liveAppEvents).map(({ key }) => key));
    return all.filter((key) => named.has(key));
  }, [saving, known, isWritten, resting, liveAppEvents]);
  const packedCount = useOneByOne(goesIn.length);
  const packed = useMemo(() => new Set(goesIn.slice(0, packedCount)), [goesIn, packedCount]);
  const lastIn = known?.rows.find(({ key }) => key === goesIn[packedCount - 1])?.name;
  const saved = receipt && phase === 'saved' ? receipt : null;
  const inFile = useMemo(() => (saved ? whatIsKnown(saved.table, saved.to) : null), [saved]);
  const said = phase === 'ready' ? heading ?? 'Nothing to save yet' : inFile?.title ?? '';
  const choose = (next: LeftOut) => {
    setLeftOut(newest(seen, leftOut, next));
    setError(null);
  };
  const lines = known ? linesOf(known, table, {
    onLookAgain: lookAgain,
    onForget: () => choose(forget(table)),
    onAccept: () => setSeen(accept(seen, leftOut)),
    onChoose: (keys, on) => choose(keys.reduce((out, key) => put(out, key, on), leftOut)),
  }) : [];
  const looks = phase === 'idle' || phase === 'scanning';
  const hasPlaces = choosesFolder || !!cloud;
  const again = { label: 'Try again', run: () => void save() };
  const otherPlace = { label: 'Choose another place', run: () => { setAsksPlace(true); setPhase('ready'); } };
  /** The window of the system asks for the name of a file in another folder. This screen asks for the others. */
  const otherName = { label: 'Choose another name', run: () => { if (place === 'elsewhere') void save(); else setPhase('ready'); } };
  const nothing = !!known && known.rows.length === 0 && !known.contents;

  return (
    <div ref={root} className="tone-save flex h-full flex-col" data-testid="save-flow">
      <FlowBar title="Save this computer" icon={HardDrive} onBack={back} backTestId="save-flow-back" tools={tools} onHistory={onHistory} />
      {banner && <div className="px-6 pt-4">{banner}</div>}
      <p role="status" className="sr-only">{said}</p>

      {phase === 'scan-failed' && (
        <Column>
          <StepHeading step="scan-failed" sub={error?.message}>{error?.title}</StepHeading>
          <div className="mt-7 flex justify-center"><GoButton onClick={lookAgain}>Try again</GoButton></div>
        </Column>
      )}

      {phase === 'ready' && known && nothing && (
        <Column>
          <StepHeading step="empty" sub={known.unreadWords ?? known.unsure[0]?.text ?? 'Endstate found no apps on this computer'}>Nothing to save yet</StepHeading>
          {/* The words below the heading say already what could not be read. */}
          <SaveLines lines={lines.filter((line) => line.press?.run !== lookAgain)} isAll />
          <div className="mt-7 flex justify-center gap-2.5"><GoButton onClick={lookAgain}>Look again</GoButton><SideButton onClick={leave}>Done</SideButton></div>
        </Column>
      )}

      {phase === 'not-saved' && known && error && (
        <Column>
          <div role="alert" data-testid="save-flow-error">
            <StepHeading step="not-saved" sub={error.message}>{error.title}</StepHeading>
          </div>
          <div className="mt-4 lg:mt-8"><SaveBox name={place === 'cloud' ? cloudName : `${cleaned}${ending}`} contents={holdsOf(known)} items={known.rows.filter(isPacked)} isOpen /></div>
          <StepButtons>
            {error.changed ? <GoButton onClick={lookAgain}>Look again</GoButton> : (error.renames ? [otherName, hasPlaces && otherPlace] : error.elsewhere && hasPlaces ? [otherPlace, again] : [again, hasPlaces && otherPlace]).map((one, index) => one && (
              index === 0 ? <GoButton key={one.label} onClick={one.run}>{one.label}</GoButton> : <SideButton key={one.label} onClick={one.run}>{one.label}</SideButton>
            ))}
          </StepButtons>
        </Column>
      )}

      {/* One board for the look and for its answer, so that each app stays where it came. */}
      {(looks || ((phase === 'ready' || saving) && known && !nothing)) && (
        <SaveBoard
          known={looks ? null : known}
          looking={looks ? {
            title: engineConnected && !engineProblem ? 'Finding your apps' : 'Endstate can’t look yet',
            // A page that nobody sees draws no apps.
            soFar: open ? soFar : { ...soFar, items: [], slots: 0 },
            says: phase === 'scanning' ? <CaptureProgress stage={captureStage} waiting={resting} waitsFor={waitsFor} note={soFar.newest ?? (soFar.from && seenBefore(soFar.from, new Date()))} />
              : engineConnected && (engineProblem ?? (isRunning && 'Another run has to finish first')) && <p className="mt-1.5 text-center text-[15px] text-muted-foreground lg:mt-3 lg:text-[17px]">{engineProblem ?? 'Another run has to finish first'}</p>,
          } : undefined}
          packing={saving && known ? {
            // Only the engine knows how far it is. A copy of its file has no such number.
            title: isAsFound || packed.size === 0 || known.counts.apps === 0 || packed.size === goesIn.length && isWritten ? `Packing ${known.contents}` : `Packing ${Math.min(packed.size, known.counts.apps)} of ${formatCount(known.counts.apps, 'app')}`,
            packed,
            says: isAsFound ? <p className="mt-1.5 truncate text-center text-[15px] text-muted-foreground lg:mt-3 lg:text-[17px]">{lastIn}</p>
              : <CaptureProgress stage={captureStage} waiting={resting} waitsFor={waitsFor} note={lastIn} />,
            name: place === 'cloud' ? cloudName : `${cleaned}${ending}`,
          } : undefined}
          leftOut={leftOut}
          onLeftOut={choose}
          lines={lines}
        >
          {looks ? <RoomForPlace /> : !saving && <SavePlaceRow
            name={name}
            ending={ending}
            onName={(next) => { named.current = true; setName(next); setTaken(null); }}
            problem={problem}
            place={place}
            onPlace={(next) => { setPlace(next); setTaken(null); }}
            choosesFolder={choosesFolder}
            folder={folder}
            cloud={cloud}
            partial={partial}
            taken={taken}
            onNotTaken={() => setTaken(null)}
            holds={holdsOf(known!)}
            startOpen={asksPlace}
            onReplace={() => void replace()}
            onKeepBoth={() => void keepBoth()}
            onSave={() => void save()}
            disabled={!!problem || !heading || isRunning}
          />}
        </SaveBoard>
      )}

      {saved && inFile && (
        <Column>
          <SaveReceipt
            fileName={saved.to.place === 'cloud' ? cloudName : saved.to.path?.replace(/^.*[\\/]/, '') ?? `${cleaned}${ending}`}
            known={inFile}
            problem={saved.problem}
            onLookAgain={lookAgain}
            backup={autoBackupState === 'idle' ? null : { name: cloudName, state: autoBackupState, onSignIn: onOpenHostedBackup }}
            dailySave={saved.to.path && !saved.held.partial ? dailySave : null}
            onShowFile={saved.to.path && onOpenSavedFolder ? () => void onOpenSavedFolder(saved.to.path!) : undefined}
            copyTo={saved.to.place !== 'cloud' && !saved.held.partial && saved.held.outputPath && onPushToHostedBackup && (autoBackupState === 'idle' || autoBackupState === 'paused')
              ? { name: cloudName, onCopy: () => void onPushToHostedBackup(saved.held.outputPath!).catch(() => {}) } : undefined}
            onSaveAnother={() => { setTaken(null); setPhase('ready'); }}
            onDone={leave}
          >
            {cloudInvitationVisible && (
              <div ref={cloudInvitationRef} className="mx-auto mt-5 max-w-[640px]">
                <Card role="status" aria-live="polite" data-testid="save-flow-cloud-invitation" className="border-primary/30 bg-primary/10">
                  <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3">
                      <Cloud className="mt-0.5 h-5 w-5 text-primary" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium">Your setup is saved locally</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          In the file: {[inFile.contents, ...inFile.besides].filter(Boolean).join(', ')}
                        </p>
                        <p className="mt-4 text-sm font-medium">Keep an encrypted version with Endstate Cloud</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">Store protected versions of this setup without managing the backup location yourself.</p>
                      </div>
                    </div>
                    <div className="flex flex-shrink-0 flex-wrap items-center gap-2">
                      <Button type="button" variant="primary" onClick={() => { if (dismissCloudInvitation()) onOpenHostedBackup?.(); }} data-testid="save-flow-cloud-invitation-accept">Open Endstate Cloud</Button>
                      <Button type="button" variant="ghost" onClick={dismissCloudInvitation} data-testid="save-flow-cloud-invitation-dismiss">Keep it local</Button>
                      <Button type="button" variant="ghost" size="icon" aria-label="Dismiss Endstate Cloud invitation" onClick={dismissCloudInvitation}>
                        <X className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </SaveReceipt>
        </Column>
      )}
    </div>
  );
}
