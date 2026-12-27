import { ownEntry } from '@/lib/own-entry';
import type {
  ConfigResolution,
  ConfigResolutionKind,
  ConfigResolutionStatus,
} from '@/types';
import { disposition, foldedLine } from '@/lib/config-resolution-fold';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { joinPhrases } from '@/lib/settings-kind';
import { fitAdvice, fitText } from '@/lib/setup-reasons';
import { adviceText, asLine, oneLine, plainSentences } from '@/lib/setup-text';

interface ConfigResolutionListProps {
  resolutions: ConfigResolution[];
  moduleDisplayNames?: ReadonlyMap<string, string>;
  /** The answer of a look, before a run. */
  isLook?: boolean;
  /** Another line says already what the person has to know of this one. Here only the details have it. */
  isTold?: (resolution: ConfigResolution) => boolean;
}

/** One card per composite `(resolution, label, words)` group. */
interface ResolutionGroup {
  key: string;
  resolution: ConfigResolutionKind;
  label: string;
  /** Why they stay out, or how they fit. The sentence of the engine is in the details. */
  words: string;
  members: ConfigResolution[];
}

const STATUS_WORDS: Record<ConfigResolutionStatus, string> = {
  planned: 'Comes along',
  restored: 'Came along',
  skipped: 'Left as it was',
  failed: 'Did not come along',
  rolled_back: 'Put back as it was before',
  rollback_failed: 'Could not be put back as it was',
};

/** What a look says of settings that do not come. Nothing happened to them yet. */
export const LOOK_WORDS: Partial<Record<string, string>> = { skipped: 'Stays as it is', failed: 'Does not come along' };

/** A status that this version does not know is said as unknown. */
const statusWord = ({ status, cameInPart }: ConfigResolution, isLook: boolean): string => (cameInPart ? `${isLook ? 'Comes' : 'Came'} along only in part`
  : (isLook && ownEntry(LOOK_WORDS, status)) || (ownEntry(STATUS_WORDS, status) ?? 'Not known yet'));

export function ConfigResolutionList(
  {
    resolutions,
    moduleDisplayNames = new Map(),
    isLook = false,
    isTold = () => false,
  }: ConfigResolutionListProps,
) {
  if (resolutions.length === 0) return null;

  const isFolded = (r: ConfigResolution) => disposition(r) === 'folded';
  const items = groupsOf(resolutions.filter((r) => !isFolded(r) && !isTold(r)));
  const folded = resolutions.filter((r) => isFolded(r) || isTold(r));

  return (
    <section className="space-y-2" aria-label="Settings compatibility">
      {items.map((item) => {
        // A `direct` confirmation is a quiet muted line, never a card. A
        // failed one is not a confirmation, so it keeps its card. The label
        // says nothing to a person, so with a name the state stands there.
        if (item.resolution === 'direct' && item.members.every((m) => disposition(m) === 'direct')) {
          const words = [...new Set(item.members.map((m) => statusWord(m, isLook)))];
          const says = words.flatMap((word) => {
            const names = new Set(item.members.flatMap((m) => (statusWord(m, isLook) === word ? moduleDisplayNames.get(m.moduleId) ?? [] : [])));
            return names.size > 0 ? [`${joinPhrases([...names])}: ${word.charAt(0).toLowerCase()}${word.slice(1)}`] : [];
          });
          return (
            <p
              key={item.key}
              className="text-xs text-muted-foreground [overflow-wrap:anywhere]"
              data-testid="config-resolution-group-direct"
              data-resolution="direct"
            >
              {asLine(says.join('. ')) || item.label}
            </p>
          );
        }

        const memberCount = item.members.length;
        return (
          <article
            key={item.key}
            className="rounded-lg border border-border bg-muted/20 p-3"
            data-testid={`config-resolution-group-${item.resolution}`}
            data-resolution={item.resolution}
          >
            <div className="space-y-1">
              {/*
                Lead with the words, not the label. Groups are keyed on
                (resolution, label, words), so several groups routinely share
                one label — every card then read "Compatibility unknown" while
                the only thing telling them apart (predates checks / already
                applied / target collision / staging failed) sat at the bottom
                in muted text. The reason is the headline; the compatibility
                state is context for it.
              */}
              <p className="text-sm font-medium">{item.words || item.label}</p>
              <p className="text-xs text-muted-foreground">
                {item.words && (
                  <>
                    <span>{item.label}</span>
                    <span aria-hidden="true"> · </span>
                  </>
                )}
                <span>
                  {`${memberCount} ${memberCount === 1 ? 'setting' : 'settings'}`}
                </span>
              </p>
              <div className="space-y-1">
                {item.members.map((member) => (
                  <div
                    key={member.captureId}
                    className="flex items-start justify-between gap-3"
                  >
                    {moduleDisplayNames.get(member.moduleId) && (
                      <span className="min-w-0 text-xs font-medium text-foreground">
                        {moduleDisplayNames.get(member.moduleId)}
                      </span>
                    )}
                    <span className="max-w-[45%] flex-shrink-0 text-right text-xs text-muted-foreground">
                      {statusWord(member, isLook)}
                    </span>
                  </div>
                ))}
              </div>
              {distinct(item.members, fitAdvice).map((remediation) => (
                <p key={remediation} className="text-xs text-muted-foreground">
                  {remediation}
                </p>
              ))}
            </div>
            <DetailsDisclosure title="Configuration details" className="mt-3">
              <div className="space-y-3">
                {item.members.map((member) => (
                  <div
                    key={member.captureId}
                    data-testid={`config-resolution-${member.captureId}`}
                  >
                    {moduleDisplayNames.get(member.moduleId) && (
                      <p className="text-xs font-medium text-foreground">
                        {moduleDisplayNames.get(member.moduleId)}
                      </p>
                    )}
                    <ProvenanceList resolution={member} shown={item.words} />
                  </div>
                ))}
              </div>
            </DetailsDisclosure>
          </article>
        );
      })}
      {folded.length > 0 && (
        <FoldedCompatibility resolutions={folded} line={folded.some(isFolded) ? foldedLine(folded.filter(isFolded)) : undefined} moduleDisplayNames={moduleDisplayNames} isLook={isLook} />
      )}
    </section>
  );
}

/**
 * Resolutions that need nothing from the person fold into one quiet line. The
 * line is the compatibility notice shown before Apply; the engine's own
 * message for each setting sits behind the details disclosure, once per
 * distinct message. So does the one of settings with a row of their own.
 */
function FoldedCompatibility(
  { resolutions, line, moduleDisplayNames, isLook }: {
    resolutions: ConfigResolution[];
    line?: string;
    moduleDisplayNames: ReadonlyMap<string, string>;
    isLook: boolean;
  },
) {
  const messageGroups = groupByMessage(resolutions);
  const labels = [...new Set(resolutions.map((r) => r.label))];

  return (
    <div data-testid="config-resolution-folded">
      {line && <p className="text-xs text-muted-foreground">{line}</p>}
      <DetailsDisclosure title="Configuration details" className="mt-2">
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{labels.join(' · ')}</p>
          {messageGroups.map((group) => (
            <div key={group.message} className="space-y-2">
              <div className="space-y-1">
                <p className="text-xs font-medium text-foreground">{group.message}</p>
                {distinct(group.members, ({ remediation }) => adviceText(remediation)).map((remediation) => (
                  <p key={remediation} className="text-xs text-muted-foreground">
                    {remediation}
                  </p>
                ))}
              </div>
              {group.members.map((member) => (
                <div
                  key={member.captureId}
                  className="space-y-1"
                  data-testid={`config-resolution-${member.captureId}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    {moduleDisplayNames.get(member.moduleId) && (
                      <p className="min-w-0 text-xs font-medium text-foreground">
                        {moduleDisplayNames.get(member.moduleId)}
                      </p>
                    )}
                    <span className="ml-auto max-w-[45%] flex-shrink-0 text-right text-xs text-muted-foreground">
                      {statusWord(member, isLook)}
                    </span>
                  </div>
                  <ProvenanceList resolution={member} shown={group.message} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </DetailsDisclosure>
    </div>
  );
}

/** Groups by the engine message, keeping first-occurrence order. */
function groupByMessage(
  resolutions: ConfigResolution[],
): Array<{ message: string; members: ConfigResolution[] }> {
  const groups = new Map<string, ConfigResolution[]>();
  for (const resolution of resolutions) {
    const members = groups.get(resolution.message);
    if (members) members.push(resolution);
    else groups.set(resolution.message, [resolution]);
  }
  return [...groups].map(([message, members]) => ({ message, members }));
}

function ProvenanceList({ resolution, shown }: { resolution: ConfigResolution; /** What stands above it. */ shown: string }) {
  return (
    <dl className="space-y-1 text-xs text-muted-foreground">
      {provenanceEntries(resolution, shown).map(([label, value]) => (
        <div key={label} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-2">
          <dt>{label}</dt>
          <dd className="break-all font-mono">{oneLine(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One group for each `(resolution, label, words)`, in the order of the first row of each. */
function groupsOf(resolutions: ConfigResolution[]): ResolutionGroup[] {
  const groups = new Map<string, ResolutionGroup>();
  for (const resolution of resolutions) {
    const key = groupKey(resolution);
    const group = groups.get(key);
    if (group) group.members.push(resolution);
    else groups.set(key, { key, resolution: resolution.resolution, label: resolution.label, words: wordsOf(resolution), members: [resolution] });
  }
  return [...groups.values()];
}

/** Collision-safe composite key over the engine-owned grouping fields. */
function groupKey(resolution: ConfigResolution): string {
  return JSON.stringify([resolution.resolution, resolution.label, wordsOf(resolution)]);
}

/** Without a reason the engine names the two versions of settings that go into a folder of another version. */
const wordsOf = (resolution: ConfigResolution): string => asLine(fitText(resolution) ?? plainSentences(resolution.message));

const distinct = (members: ConfigResolution[], textOf: (member: ConfigResolution) => string | undefined): string[] =>
  [...new Set(members.flatMap((member) => textOf(member) ?? []))];

function provenanceEntries(resolution: ConfigResolution, shown: string): Array<[string, string]> {
  const entries: Array<[string, string | undefined | null]> = [
    ['Capture ID', resolution.captureId],
    ['Module ID', resolution.moduleId],
    ['Config set ID', resolution.configSetId],
    ['Source instance', resolution.sourceInstance
      ? JSON.stringify(resolution.sourceInstance)
      : undefined],
    ['Source instance ID', resolution.sourceInstanceId],
    ['Target instance ID', resolution.targetInstanceId],
    ['Target candidates', JSON.stringify(resolution.targetCandidates)],
    ['Source generation', resolution.sourceGeneration],
    ['Source fingerprint', resolution.sourceGenerationFingerprint],
    ['Target generation', resolution.targetGeneration],
    ['Migration path', JSON.stringify(resolution.migrationPath)],
    ['Capture module revision', resolution.captureModuleRevision],
    ['Restore module revision', resolution.restoreModuleRevision],
    ['Resolved targets', JSON.stringify(resolution.resolvedTargets)],
    ['Reason', resolution.reason],
    ['Endstate', asLine(oneLine(resolution.message)) === asLine(oneLine(shown)) ? null : resolution.message],
  ];

  return entries.filter((entry): entry is [string, string] => entry[1] != null);
}
