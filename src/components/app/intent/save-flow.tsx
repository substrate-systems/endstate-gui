/**
 * SaveFlow - look for the apps, let the person leave things out, save one file (ADR-001).
 *
 * The scan writes the file; Save copies it. No in-GUI capture history: the result lives as long as the screen.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { HardDrive } from 'lucide-react';
import type { AppEvent } from '@/lib/apply-utils';
import { PACKED_AFTER, useAppsSoFar, useOneByOne, type FoundApp } from '@/lib/apps-so-far';
import { isStorageFull } from '@/lib/backup-errors';
import { holdCaptures } from '@/lib/captures';
import { whileWorkChanges } from '@/lib/computer-state';
import { EngineEnvelopeError } from '@/lib/engine-envelope-error';
import { rememberApps } from '@/lib/known-apps';
import { DEFAULT_BUNDLE_EXTENSION } from '@/lib/profile-extensions';
import { accept, compare, forget as forgetWaiting, newest, nextLook, NOTHING_SEEN, put, putSettings, tableOf, withKept, type LeftOut, type Seen, type Table } from '@/lib/save-choices';
import { isSure, namesOf, whatIsKnown, type KnownSave, type SavedTo } from '@/lib/save-known';
import { LockedSaveFailed, lockedName, unlockedName } from '@/lib/locked-save';
import { loginsIn, type LoginIn, type LoginsIn } from '@/lib/save-logins';
import { exact, foundAllApps, lacksOf, packageOf } from '@/lib/save-model';
import { belowWaiting, GOES_ON, NOTHING_CHANGES, seenBefore, WAITING_TITLE } from '@/lib/manage-model';
import { cleanName, firstName, freeName, nameProblem } from '@/lib/save-name';
import { joinPhrases } from '@/lib/settings-kind';
import { motionAllowed } from '@/lib/motion';
import { NOT_WRITTEN, saveFailure, type SaveFailure } from '@/lib/save-failure';
import { oneLine } from '@/lib/setup-text';
import { useShownStep } from '@/lib/since';
import type { CaptureStage } from '@/lib/streaming-events';
import { useOneRun } from '@/lib/use-one-run';
import type { EndstateCaptureData, SubscriptionStatus } from '@/types';
import { FlowBar } from '../board/flow-bar';
import { LookCard, type LookStep } from '../board/look-card';
import { GoButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Question } from '../board/question';
import { Column } from '../board/room';
import { holdsOf, isPacked, SaveBoard } from '../save/save-board';
import { SaveBox } from '../save/save-box';
import { LeadLine, linesOf, MoreNotes, withLead } from '../save/save-lines';
import { NOTHING_TYPED, SaveLock, type Typed } from '../save/save-lock';
import { NameTaken, SavePlaceRow, type CloudPlace, type SavePlace } from '../save/save-place';
import { SaveReceipt } from '../save/save-receipt';
import type { SaveSwitch } from '../manage/daily-panel';

type Phase = 'idle' | 'scanning' | 'scan-failed' | 'ready' | 'lock' | 'saving' | 'locking' | 'not-saved' | 'saved';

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
  /** Locks the file. Only for this call: no state and no store keeps it. */
  password?: string;
  /** The engine locks the file at this path now. The lock begins when this is done. */
  onLocking?: (path: string) => Promise<void>;
  /** The person wants to replace the file that is there. Without it, a locked file replaces none. */
  replaces?: boolean;
  /** Files from before on this page that anyone can read, with a login in them. */
  withLogin?: readonly string[];
}

export interface SaveOutcome {
  saved: boolean;
  path?: string;
  /** Whether the file is on the own disk of this computer. Absent when the app does not know it. */
  onThisDisk?: boolean;
  /** The file has a password, so the scheduled checks do not use it. */
  locked?: boolean;
  /** After a locked save: the newest save without a password in the same folder, and how many more there are. */
  stillThere?: { name: string; path: string; more: number };
  /** Those of `withLogin` that are still there beside the new file. */
  withLogin?: readonly string[];
}

/** A file that this page wrote without a password, with a login in it. */
interface FileWithLogin {
  path: string;
  name: string;
  /** In the folder of the saves, where Endstate may delete it. */
  isInFolder: boolean;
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
  /** When that file was written last, or null when the system does not say it. */
  onWrittenAt?: (fileName: string) => Promise<string | null>;
  /** The engine makes and opens a save with a password. Without it, no word here is about one. */
  canLock?: boolean;
  /** The person went on without a password at an earlier save to this computer. */
  savesWithoutPassword?: boolean;
  /** The folder of Endstate is known to lie on the own disk of this computer. Absent means that nobody knows. */
  isFolderOnOwnDisk?: boolean;
  /** Remembers that answer, for the own disk of this computer as the place. Never the password. */
  onPasswordChoice?: (without: boolean) => void;
  /** The scheduled checks are on. They cannot open a file with a password. */
  scheduledChecks?: boolean;
  onSaveToFile: (result: CaptureResult, target: SaveTarget) => Promise<SaveOutcome>;
  onOpenSavedFolder?: (savedPath: string) => void | Promise<void>;
  /** The scheduled checks are on and compare with this file. */
  isOfChecks?: (path: string) => Promise<boolean>;
  /** Deletes a file in the folder of the saves, and says whether it is gone. It tells the person itself when not. */
  onDeleteSave?: (path: string) => Promise<boolean>;
  /** What the engine says of its own copy of the file at this place. */
  saveNote?: { path: string; lines: string[]; cause?: string } | null;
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
  autoBackupState?: 'idle' | 'backing-up' | 'backed-up' | 'paused' | 'full';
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
const NO_CHANGE = 'Nothing on this computer has changed';
const NOT_READY = 'Not ready';

/** How the person wants the file. `asked`: they said so on the page for the password, so a question leads back there. */
interface Way { asked: boolean; password?: string; /** It had a password, and nobody keeps one. */ isForgotten?: boolean }
const nameIn = (base: string, { password }: Way) => (password === undefined ? base : cleanName(lockedName(base)));
/** Two looks without the same things have the same key. */
const choiceOf = ({ ids, withoutKept }: Table) => JSON.stringify([ids, withoutKept]);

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

/** What anyone can read in a file without a password. */
function readableIn({ counts, addedKinds }: KnownSave): string {
  if (counts.withSettings === 0) {
    const lists = [...(counts.apps > 0 ? ['apps'] : []), ...addedKinds];
    return lists.length > 0 ? `the list of your ${joinPhrases(lists)}` : 'what is in it';
  }
  const settings = `the settings of ${counts.withSettings}\u00a0${counts.withSettings === 1 ? 'app' : 'apps'}`;
  return addedKinds.length > 0 ? `${settings} and the names of your ${joinPhrases([...addedKinds])}` : settings;
}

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
  onWrittenAt,
  canLock = false,
  savesWithoutPassword = false,
  isFolderOnOwnDisk = false,
  onPasswordChoice,
  scheduledChecks = false,
  onSaveToFile,
  onOpenSavedFolder,
  isOfChecks,
  onDeleteSave,
  saveNote,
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
  const [takenFile, setTaken] = useState<{ name: string; /** With " (locked)" when it gets a password. */ as: string; at: string | null } | null>(null);
  /** What the screen showed, and what became of the things that the person left out. It outlives a look that fails. */
  const [seen, setSeen] = useState<Seen>(NOTHING_SEEN);
  /** Endstate waits before it asks the package manager again. */
  const [resting, setResting] = useState(false);
  /** The save that a person can look at now: what they chose from, what was written, and where it went. */
  const [receipt, setReceipt] = useState<{ table: Table; held: CaptureResult; to: SavedTo; stillThere?: SaveOutcome['stillThere'] } | null>(null);
  /** The newest first. Leaving the login out of the next file takes it out of none of these. */
  const [withLogin, setWithLogin] = useState<readonly FileWithLogin[]>([]);
  const [asksDelete, setAsksDelete] = useState<(FileWithLogin & { isOfChecks: boolean }) | null>(null);
  const [isDeleting, setDeleting] = useState(false);
  /** Why the copy that the person asked for did not reach the online backup. */
  const [copyFailure, setCopyFailure] = useState<{ isFull: boolean; message: string } | null>(null);
  const [error, setError] = useState<SaveFailure | null>(null);
  /** The person came back from a failed save to choose another place. */
  const [asksPlace, setAsksPlace] = useState(false);
  /** The file that is written now, or was not written. */
  const [fileName, setFileName] = useState('');
  /** The capture without what the person left out on the page for the password, so that Save needs no other one. */
  const [prepared, setPrepared] = useState<{ of: string; held: CaptureResult } | null>(null);
  /** The settings that go out now. The page keeps what it showed until the engine has looked again. */
  const [leaving, setLeaving] = useState<{ key: string; logins: LoginsIn } | null>(null);
  /** Goes up when the fields of the password have to be empty. */
  const [lockPage, setLockPage] = useState(0);
  /** The password, in the memory of this page alone. `forget` is the end of it. */
  const typed = useRef<Typed>(NOTHING_TYPED);
  const way = useRef<Way>({ asked: false });
  const forget = () => {
    typed.current = NOTHING_TYPED;
    way.current = { asked: false, isForgotten: way.current.isForgotten || way.current.password !== undefined };
  };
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
  /**
   * Spent for the lifetime of this mount, set the moment the invitation is
   * presented. The persisted flags are the durable guard, but they only take
   * effect once the parent has written and propagated them; this makes a second
   * presentation impossible in the meantime — including Back to the apps,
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
  const dismissCloudInvitation = (): boolean => {
    if (onCloudInvitationDismissed?.() !== true) return false;
    setCloudInvitationVisible(false);
    return true;
  };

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
    setPrepared(null);
    forget();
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

  /** Only a suggestion: Save asks the folder again. */
  const suggestName = async (ending: string) => {
    if (named.current) return;
    const first = firstName(new Date());
    const free = onIsTaken ? await freeName(first, (candidate) => onIsTaken(candidate + ending)).catch(() => null) : null;
    if (!named.current) setName(free ?? first);
  };

  const scan = (next: 'ready' | 'lock' = 'ready') => oneRun(async () => {
    const chosen = choices();
    forgetLook();
    setPhase('scanning');
    // The name of the file stands there before the look has ended.
    const suggested = suggestName(endingOf(null));
    try {
      const found = await capture(onStartCapture);
      await suggested;
      if (endingOf(found) !== endingOf(null)) await suggestName(endingOf(found));
      const kept = nextLook(seen, chosen, found, isSure);
      setLeftOut(kept.leftOut);
      setSeen(kept.seen);
      setResult(found);
      // As in Manage: a look that could not read a place does not replace the last complete one.
      if (foundAllApps(found)) rememberApps(appsOf(whatIsKnown(tableOf(kept.seen, new Set()))));
      setPhase(next);
    } catch (failure) {
      setError({ title: 'Endstate couldn’t look for your apps', message: messageOf(failure, 'Something went wrong, and no reason was given'), elsewhere: false });
      setPhase('scan-failed');
    }
  });

  // A look that is under way when the person asks began before that too, so it is let go as soon as it ends.
  const answered = useRef(asked);
  useEffect(() => {
    if (answered.current === asked || phase === 'scanning' || phase === 'saving' || phase === 'locking') return;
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

  // The screen stays mounted elsewhere, and the password does not. What is saved now still has it.
  useEffect(() => {
    if (open || phase === 'saving' || phase === 'locking') return;
    forget();
    setLockPage((page) => page + 1);
    // A question about the name of a locked file is not for a file without a password.
    setTaken(null);
    // `forget` is new on each render, and reads only references.
  }, [open, phase]);

  // ── Saving ─────────────────────────────────────────────────────────────
  const table = useMemo(() => tableOf(seen, leftOut), [seen, leftOut]);
  const known = useMemo(() => (result ? whatIsKnown(table) : null), [result, table]);
  const partial = table.ids.length > 0;
  // Without the files that it only keeps, a save still has the whole computer. The engine writes it anew all the same.
  const isAsFound = !partial && table.withoutKept.length === 0;
  const heading = known?.contents ? `Save ${known.contents}` : null;
  const locks = canLock && ending === DEFAULT_BUNDLE_EXTENSION && !!result;
  // Only a file with a password has a name that says "locked".
  const cleaned = locks ? unlockedName(name) : cleanName(name);
  const cloudName = hostedBackupProviderKind === 'self-hosted' ? 'Your backup server' : hostedBackupProviderKind === 'unknown' ? 'Your backup service' : 'Endstate Cloud';
  const cloud: CloudPlace | null = hostedBackupSupported && onOpenHostedBackup ? {
    name: cloudName,
    missing: onPushToHostedBackup ? null : !hostedBackupSignedIn ? 'Sign in first' : hostedBackupSubscriptionStatus === 'active' ? NOT_READY : 'Needs a subscription',
    onOpen: onOpenHostedBackup,
  } : null;
  const problem = place !== 'cloud' ? nameProblem(cleaned) ?? (locks ? nameProblem(cleanName(lockedName(cleaned))) : null)
    // The place never changes by itself: the person would look for the file where it is not.
    : !onPushToHostedBackup ? `${cloudName} is not ready${!cloud?.missing || cloud.missing === NOT_READY ? '' : `: ${cloud.missing.toLowerCase()}`}. You can choose another place.`
      : partial ? `${cloudName} holds the whole computer. Choose another place, or bring back what you left out.` : null;
  const taken = takenFile?.name === cleaned && place === 'folder' ? takenFile : null;
  const logins = useMemo((): LoginsIn | null => {
    if (!known || !result) return null;
    const held = prepared?.of === choiceOf(table) ? prepared.held : null;
    return held ? loginsIn(whatIsKnown(compare(table, seen, held).table), held.privateContent, true) : loginsIn(known, result.privateContent);
  }, [known, result, prepared, table, seen]);
  /** An answer is for the own disk of this computer. A file for another place is about to travel, and so is one in a folder that a service copies. */
  const isForThisDisk = place === 'folder' && isFolderOnOwnDisk;
  /** A login in the file asks again. */
  const asksPassword = locks && place !== 'cloud' && (!isForThisDisk || !savesWithoutPassword || !!logins?.found.length);

  /** Where a question or a stopped save leads: to the page that it came from. */
  const pageBefore = ({ asked }: Way): Phase => (asked ? 'lock' : 'ready');
  /** The fields are empty each time that a person comes here. */
  const askPassword = () => {
    forget();
    setLockPage((page) => page + 1);
    setTaken(null);
    setError(null);
    setPhase('lock');
  };

  // A second look can find nothing to save, and then there is nothing to lock.
  useEffect(() => {
    if (phase === 'lock' && (!heading || !locks)) setPhase('ready');
  }, [phase, heading, locks]);

  const notSaved = (failure: SaveFailure | string, changed = false) => {
    setError(typeof failure === 'string' ? { title: NOT_WRITTEN, message: failure, elsewhere: false, changed } : failure);
    setPhase('not-saved');
  };

  /** Writes the file. Only inside the latch of one run. */
  const write = (base: string, next: Way, replaces = false) => whileWorkChanges('capture', async () => {
    if (!result || !known) return;
    setTaken(null);
    setError(null);
    setAsksPlace(false);
    setFileName(nameIn(base, next) + ending);
    const isPrepared = prepared?.of === choiceOf(table);
    setWritten(isAsFound || isPrepared);
    setPhase('saving');
    let packedAt = Date.now() + PACKED_AFTER;
    try {
      const held = isAsFound ? result : isPrepared ? prepared.held : { ...(await capture(() => onCaptureWithout(table.ids, table.withoutKept))), ...(partial && { partial }) };
      if (!isAsFound && !isPrepared) {
        setWritten(true);
        packedAt = Date.now() + PACKED_AFTER;
      }
      const written = compare(table, seen, held);
      const back = namesOf(written.back, known.labels);
      if (back.length > 0) return notSaved(`${joinPhrases(back)} ${back.length === 1 ? 'is' : 'are'} here again, and you left ${back.length === 1 ? 'it' : 'them'} out. ${NO_FILE}`, true);
      // Settings can change after the look. Nobody saw this login yet, so the page comes back with it.
      if (locks && place !== 'cloud' && !next.asked && loginsIn(whatIsKnown(written.table), held.privateContent, true).found.length > 0) {
        setPrepared({ of: choiceOf(table), held });
        return askPassword();
      }
      let outcome: SaveOutcome;
      if (place === 'cloud') outcome = { saved: !!held.outputPath && await onPushToHostedBackup!(held.outputPath) };
      else outcome = await onSaveToFile(held, {
        fileName: nameIn(base, next) + ending, place,
        ...(withLogin.length > 0 && { withLogin: withLogin.map(({ path }) => path) }),
        ...(next.password !== undefined && {
          password: next.password, replaces,
          onLocking: async (path) => {
            if (motionAllowed()) await new Promise((resolve) => setTimeout(resolve, packedAt - Date.now()));
            setFileName(path.replace(/^.*[\\/]/, ''));
            setPhase('locking');
          },
        }),
      });
      if (!outcome.saved) return setPhase(next.asked ? 'lock' : receipt ? 'saved' : 'ready');
      // A file that is not known to be locked is never called so.
      if (next.password !== undefined && !outcome.locked) throw new Error('Endstate cannot tell whether the file is locked. Look at it before you give it to anyone');
      way.current = { asked: false };
      typed.current = NOTHING_TYPED;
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
      setName(base);
      const { path, locked } = outcome;
      const isReadable = !!path && !locked && loginsIn(whatIsKnown(written.table), held.privateContent, true).found.length > 0;
      setWithLogin((before) => [
        ...(isReadable ? [{ path, name: path.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, ''), isInFolder: place === 'folder' }] : []),
        ...before.filter((one) => one.path !== path && outcome.withLogin?.includes(one.path) !== false),
      ]);
      setReceipt({ table: written.table, held, to: { place, path: outcome.path, onThisDisk: outcome.onThisDisk, locked: outcome.locked }, stillThere: outcome.stillThere });
      setCopyFailure(null);
      setPhase('saved');
      onSaved?.(outcome.path);
    } catch (failure) {
      // A file with this name came into the folder after the look there. It is as it was.
      if (failure instanceof LockedSaveFailed && failure.failure.kind === 'name-taken' && place === 'folder') return askAboutName(base, next);
      // The engine names an id that it no longer finds before it writes anything.
      const changed = !isAsFound && failure instanceof EngineEnvelopeError && failure.code === 'MANIFEST_VALIDATION_ERROR';
      if (place === 'cloud' && isStorageFull(failure)) notSaved({ title: NOT_WRITTEN, message: `${cloudName} is full. Make room there, or choose another place`, elsewhere: true });
      else notSaved(changed ? 'The apps on this computer have changed' : saveFailure(failure), changed);
    }
  });

  const askAboutName = async (base: string, next: Way) => {
    const as = nameIn(base, next);
    const at = await onWrittenAt?.(as + ending).catch(() => null) ?? null;
    setName(base);
    setPhase(pageBefore(next));
    setTaken({ name: base, as, at });
  };
  /** The name is fixed now, so this is when the folder is asked for it. */
  const saveAs = async (next: Way) => {
    way.current = next;
    setError(null);
    setTaken(null);
    if (place === 'folder' && onIsTaken) {
      try {
        if (await onIsTaken(nameIn(cleaned, next) + ending)) return await askAboutName(cleaned, next);
      } catch {
        setFileName(nameIn(cleaned, next) + ending);
        return notSaved(`Endstate couldn't look into the folder. ${NO_FILE}`);
      }
    }
    await write(cleaned, next);
  };
  // Each press starts one run, and its look into the folder is a part of that run.
  const save = () => oneRun(async () => {
    if (problem) return setPhase('ready');
    if (asksPassword) return askPassword();
    await saveAs({ asked: false });
  });
  /** With the password that was given, as long as the page has it. */
  const tryAgain = () => oneRun(async () => {
    if (problem) return setPhase('ready');
    // The folder can be another one now, and an earlier no does not count for each.
    if (way.current.isForgotten || (!way.current.asked && asksPassword)) return askPassword();
    await saveAs(way.current);
  });
  const saveLocked = (isLocked: boolean) => oneRun(async () => {
    if (problem) return toBoard();
    if (isForThisDisk) onPasswordChoice?.(!isLocked);
    await saveAs({ asked: true, password: isLocked ? typed.current.first : undefined });
  });
  const replace = () => oneRun(async () => (way.current.isForgotten || (!way.current.asked && asksPassword) ? askPassword() : write(cleaned, way.current, true)));
  const keepBoth = () => oneRun(async () => {
    const next = way.current;
    if (next.isForgotten || (!next.asked && asksPassword)) return askPassword();
    let free: string | null;
    try {
      free = await freeName(cleaned, async (candidate) => !!onIsTaken && onIsTaken(nameIn(candidate, next) + ending));
    } catch {
      return notSaved(`Endstate couldn't look into the folder. ${NO_FILE}`);
    }
    if (free === null) return notSaved(`Too many files have this name. Choose another one. ${NO_FILE}`);
    await write(free, next);
  });
  /** Takes the settings with a login out of this save. The engine looks again, because its answer can name another app. */
  const leaveSettingsOut = (login: LoginIn) => oneRun(() => whileWorkChanges('capture', async () => {
    if (!login.row || !logins) return;
    const mine = look.current;
    const next = newest(seen, leftOut, putSettings(leftOut, login.row, false));
    const after = tableOf(seen, next);
    setLeaving({ key: login.key, logins });
    setLeftOut(next);
    try {
      const held = { ...(await capture(() => onCaptureWithout(after.ids, after.withoutKept))), ...(after.ids.length > 0 && { partial: true }) };
      if (mine === look.current) setPrepared({ of: choiceOf(after), held });
    } catch (failure) {
      // They are left out all the same. Save captures again, and says what went wrong then.
      console.warn('[save] capture without these settings failed:', messageOf(failure, 'no reason'));
    } finally {
      setLeaving(null);
    }
  }));

  // What the page does not hold goes: after a new look, after another choice, and when the person leaves. A run that
  // makes a file has one that is in none of these yet. It stays until this says next what the page holds.
  const isBetween = phase === 'saving' || phase === 'locking' || leaving !== null;
  useEffect(() => {
    if (!isBetween) void holdCaptures([result?.outputPath, prepared?.held.outputPath, receipt?.held.outputPath]);
  }, [isBetween, phase, result, prepared, receipt]);
  useEffect(() => () => { void holdCaptures([]); }, []);

  const askDelete = async (file: FileWithLogin) => setAsksDelete({ ...file, isOfChecks: await isOfChecks?.(file.path) ?? false });
  const deleteFile = async () => {
    if (!asksDelete || !onDeleteSave || isDeleting) return;
    setDeleting(true);
    try {
      if (await onDeleteSave(asksDelete.path)) setWithLogin((all) => all.filter(({ path }) => path !== asksDelete.path));
    } finally {
      setDeleting(false);
      setAsksDelete(null);
    }
  };

  const leave = () => {
    // The engine has no command that stops a look, so it goes on and is here when the person comes back.
    if (phase !== 'scanning') {
      letGo();
      onFlowReset?.();
    }
    onBack();
  };
  const toBoard = () => { forget(); setTaken(null); setPhase('ready'); };
  // From the page after a save, Back leads to the apps, for another file.
  const back = phase === 'saving' || phase === 'locking' ? undefined : phase === 'not-saved' || phase === 'lock' || phase === 'saved' ? toBoard : leave;
  const lookAgain = () => { onFlowReset?.(); void scan(); };
  /** After a locked save, the next one asks for a password again. */
  const saveAgain = () => { onFlowReset?.(); void scan(receipt?.to.locked ? 'lock' : 'ready'); };

  const looks = phase === 'idle' || phase === 'scanning';
  const canLook = engineConnected && !engineProblem;
  /** The engine has named the apps and reads their settings. It packs its result after that, and a look without settings has no such step. */
  const readsSettings = useRef(false);
  if (phase !== 'scanning' || resting || captureStage === null) readsSettings.current = false;
  else if (captureStage === 'settings') readsSettings.current = true;
  const isNamed = readsSettings.current;
  const soFar = useAppsSoFar(useMemo(() => (isNamed ? namedSoFar(liveAppEvents) : null), [isNamed, liveAppEvents]));
  /** Another run has the package managers: one of another Endstate, or one of this app. */
  const waitsForRun = !looks || !canLook ? null : phase === 'scanning' ? waitsFor && belowWaiting(waitsFor) : isRunning ? GOES_ON : null;
  const step: LookStep | null = !looks || !canLook || (!open && phase === 'idle') ? null : waitsForRun || resting ? 'waits' : isNamed ? 'settings' : 'apps';
  /** At the end it fades, and then the name, the place and Save come in its place. */
  const card = useShownStep(step, `${look.current} ${step === 'waits'}`);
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
  const saved = receipt && phase === 'saved' ? receipt : null;
  const inFile = useMemo(() => (saved ? whatIsKnown(saved.table, saved.to) : null), [saved]);
  const loginsInFile = useMemo(() => (saved && inFile ? loginsIn(inFile, saved.held.privateContent, true) : null), [saved, inFile]);
  const choose = (next: LeftOut) => {
    setLeftOut(newest(seen, leftOut, next));
    setError(null);
  };
  const lines = known ? linesOf(known, table, {
    onLookAgain: lookAgain,
    onForget: () => choose(forgetWaiting(table)),
    onAccept: () => setSeen(accept(seen, leftOut)),
    onChoose: (keys, on) => choose(keys.reduce((out, key) => put(out, key, on), leftOut)),
  }) : [];
  const nothing = !!known && known.rows.length === 0 && !known.contents;
  if (locks && place === 'folder' && !asksPassword && !nothing) {
    lines.push({ id: 'save-no-password', text: 'No password, as last time', press: { label: 'Add a password', run: () => void oneRun(async () => { if (!problem) askPassword(); }) } });
  }
  const isCloudFull = copyFailure ? copyFailure.isFull : autoBackupState === 'full';
  /** The file is there already, so a copy that fails takes nothing away from the save. */
  const copyOnline = (path: string) => {
    setCopyFailure(null);
    onPushToHostedBackup!(path).catch((failure) => setCopyFailure({ isFull: isStorageFull(failure), message: messageOf(failure, 'Try it again') }));
  };
  const hasPlaces = choosesFolder || !!cloud;
  const again = { label: 'Try again', run: () => void tryAgain() };
  const otherPlace = { label: 'Save to another place', run: () => { setAsksPlace(true); toBoard(); } };
  /** It is no answer for the next time: the person wanted a password. */
  const withoutLock = { label: 'Save without a password', run: () => void oneRun(() => saveAs({ asked: true })) };
  /** The window of the system asks for the name of a file in another folder. This screen asks for the others. */
  const otherName = { label: 'Choose another name', run: () => { if (place === 'elsewhere') void tryAgain(); else toBoard(); } };
  const said = phase === 'ready' ? heading ?? (nothing ? 'No apps found' : 'Nothing left to save') : inFile?.title ?? '';
  /** What could not be read. The words below the heading say it on a page without an app. */
  const cause = known?.unreadWords ?? known?.unsure[0]?.text;
  const others = lines.filter((line) => line.press?.run !== lookAgain);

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
          <StepHeading step="empty" sub={cause ? <span className="text-status-warning">{`${cause}. ${NO_CHANGE}`}</span> : others[0] ? <LeadLine line={others[0]} /> : NO_CHANGE}>No apps found</StepHeading>
          <div className="mt-3 flex justify-center empty:hidden"><MoreNotes lines={cause ? others : withLead(others).behind} notes={[...known.logins, ...known.notes]} /></div>
          <div className="mt-7 flex justify-center"><GoButton onClick={lookAgain}>Look again</GoButton></div>
        </Column>
      )}

      {phase === 'not-saved' && known && error && (
        <Column>
          <div role="alert" data-testid="save-flow-error">
            <StepHeading step="not-saved" middle={!error.locks} sub={error.locks ? <span className="text-status-warning">{error.message}</span> : error.message}>{error.title}</StepHeading>
          </div>
          <div className="mt-4"><SaveBox name={place === 'cloud' ? cloudName : fileName || `${cleaned}${ending}`} contents={error.locks ? known.contents ?? '' : known.inBox} items={known.rows.filter(isPacked)} isStopped /></div>
          <StepButtons>
            {error.changed ? <GoButton onClick={lookAgain}>Look again</GoButton> : (error.locks ? [again, withoutLock] : error.renames ? [otherName, hasPlaces && otherPlace] : error.elsewhere && hasPlaces ? [otherPlace, again] : [again, hasPlaces && otherPlace]).map((one, index) => one && (
              index === 0 ? <GoButton key={one.label} onClick={one.run}>{one.label}</GoButton> : <SideButton key={one.label} onClick={one.run}>{one.label}</SideButton>
            ))}
          </StepButtons>
        </Column>
      )}

      {phase === 'lock' && known && logins && (
        <Column page="lock">
          <SaveLock
            key={lockPage}
            name={`${cleaned}${ending}`}
            contents={known.contents ?? ''}
            readable={readableIn(known)}
            isLong={known.addedKinds.length > 0}
            hasSettings={known.counts.withSettings > 0}
            logins={leaving?.logins ?? logins}
            leaving={leaving?.key ?? null}
            onLeaveOut={(login) => void leaveSettingsOut(login)}
            onShowFiles={result?.outputPath && onOpenSavedFolder ? () => void onOpenSavedFolder(result.outputPath!) : undefined}
            typed={typed}
            onLock={() => void saveLocked(true)}
            onWithout={() => void saveLocked(false)}
          />
        </Column>
      )}

      {phase === 'locking' && known && (
        <Column page="locking">
          <StepHeading step="locking" sub="This takes a few seconds">Locking the file</StepHeading>
          <div className="mt-4 lg:mt-7"><SaveBox name={fileName} contents={known.contents ?? ''} items={known.rows.filter(isPacked)} lock="working" /></div>
        </Column>
      )}

      {/* One board for the look and for its answer, so that each app stays where it came. */}
      {(looks || ((phase === 'ready' || saving) && known && !nothing)) && (
        <SaveBoard
          known={looks ? null : known}
          looking={looks ? {
            title: !canLook ? 'Endstate can’t look yet' : waitsForRun ? WAITING_TITLE : soFar.from || isNamed ? 'Looking at this computer' : 'Finding your apps',
            sub: !canLook ? engineConnected && engineProblem : waitsForRun || (soFar.from ? seenBefore(soFar.from, new Date()) : NOTHING_CHANGES),
            // A page that nobody sees draws no apps, and where no look can begin there is no box that waits for some.
            soFar: open && (canLook || soFar.items.length > 0) ? soFar : { ...soFar, items: [], slots: 0 },
          } : undefined}
          packing={saving && known ? {
            // The engine gives no number of it, so none stands here. The apps still go into the file as it names them.
            title: `Packing ${known.contents}`,
            packed,
            says: <p role="status" className="mt-1 truncate text-center text-[15px] text-muted-foreground lg:mt-1.5 lg:text-[17px]">{waitsFor ?? (resting ? 'Waiting a few seconds for the package manager' : 'Your apps and their settings go into one file')}</p>,
            name: place === 'cloud' ? cloudName : fileName,
          } : undefined}
          comes={!!card?.leaves}
          leftOut={leftOut}
          onLeftOut={choose}
          lines={lines}
        >
          {card && !saving ? <LookCard {...card} belowCount={card.leaves || soFar.found !== null} /> : !looks && !saving && <SavePlaceRow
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
            taken={!!taken}
            holds={known ? holdsOf(known) : 'Your apps and their settings'}
            startOpen={asksPlace}
            onSave={() => void save()}
            disabled={!!problem || !heading || isRunning || !!leaving}
          />}
        </SaveBoard>
      )}

      {taken && (phase === 'ready' || phase === 'lock') && (
        <NameTaken
          name={taken.as} at={taken.at} onKeepBoth={() => void keepBoth()} onReplace={() => void replace()} onClose={() => setTaken(null)}
          from={() => root.current?.querySelector<HTMLElement>('button[type=submit]') ?? null}
        />
      )}

      {asksDelete && (
        <Question
          open
          title={`Delete ${asksDelete.name}?`}
          text={`A login is in it. You cannot get the file back.${asksDelete.isOfChecks ? ' Your scheduled checks use it, so they go off too. You can turn them on again after a save of everything.' : ''}`}
          className="tone-save"
          onClose={() => { if (!isDeleting) setAsksDelete(null); }}
          // The row is gone after a yes, and its button with it.
          from={() => Array.from(root.current?.querySelectorAll<HTMLElement>('[data-delete]') ?? []).find((one) => one.dataset.delete === asksDelete.path) ?? root.current?.querySelector<HTMLElement>('h1') ?? null}
        >
          <GoButton disabled={isDeleting} onClick={() => setAsksDelete(null)}>Keep it</GoButton>
          <SideButton disabled={isDeleting} aria-busy={isDeleting || undefined} onClick={() => void deleteFile()}>Delete it</SideButton>
        </Question>
      )}

      {saved && inFile && loginsInFile && (
        <Column>
          <SaveReceipt
            fileName={saved.to.place === 'cloud' ? cloudName : saved.to.path?.replace(/^.*[\\/]/, '') ?? `${cleaned}${ending}`}
            known={inFile}
            logins={loginsInFile}
            lock={saved.to.locked ? {
              checksSkipIt: scheduledChecks,
              stillThere: saved.stillThere && onOpenSavedFolder && !(saved.stillThere.more === 0 && withLogin.some(({ path }) => path === saved.stillThere!.path)) ? { name: saved.stillThere.name, more: saved.stillThere.more, onShow: () => void onOpenSavedFolder(saved.stillThere!.path) } : undefined,
            } : null}
            withLogin={withLogin.filter(({ path }) => path !== saved.to.path).flatMap((file) => (
              file.isInFolder && onDeleteSave ? [{ ...file, act: 'Delete it' as const, onAct: () => void askDelete(file) }]
              : onOpenSavedFolder ? [{ ...file, act: 'Show it' as const, onAct: () => void onOpenSavedFolder(file.path) }] : [{ ...file }]))}
            isFile={saved.to.place !== 'cloud'}
            problem={isCloudFull ? {
              text: `${cloudName} is full, so ${saved.to.onThisDisk ? 'the file is only on this computer' : 'this save is not in it'}`, warns: true,
              act: onOpenHostedBackup && { label: 'See your saves', onPress: onOpenHostedBackup },
            } : copyFailure && { text: `The copy to ${cloudName} failed. ${copyFailure.message}`, warns: true }}
            onLookAgain={saveAgain}
            onLeaveOut={(row) => { choose(putSettings(leftOut, row, false)); setTaken(null); setPhase('ready'); }}
            note={saveNote && saveNote.path === saved.to.path && saveNote.lines.length > 0 ? saveNote : null}
            backup={autoBackupState === 'idle' || autoBackupState === 'full' ? null : { name: cloudName, state: autoBackupState, onSignIn: onOpenHostedBackup }}
            invitation={cloudInvitationVisible ? { onOpen: () => { if (dismissCloudInvitation()) onOpenHostedBackup?.(); }, onClose: dismissCloudInvitation } : null}
            dailySave={saved.to.path && !saved.held.partial ? dailySave : null}
            onShowFile={saved.to.path && onOpenSavedFolder ? () => void onOpenSavedFolder(saved.to.path!) : undefined}
            copyTo={saved.to.place !== 'cloud' && !saved.held.partial && saved.held.outputPath && onPushToHostedBackup && !isCloudFull && (autoBackupState === 'idle' || autoBackupState === 'paused')
              ? { name: cloudName, onCopy: () => copyOnline(saved.held.outputPath!) } : undefined}
            onDone={leave}
          />
        </Column>
      )}
    </div>
  );
}
