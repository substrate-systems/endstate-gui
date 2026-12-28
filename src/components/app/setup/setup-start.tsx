import { useState } from 'react';
import { Cloud, FolderOpen, Monitor, RefreshCw, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { DiscoveredProfile } from '@/file-discovery';
import type { BackupListItem, SubscriptionStatus } from '@/types';
import { ProfileCloudBadge } from '@/components/app/backup/profile-cloud-badge';
import { formatRelativeTime } from '@/lib/lifecycle-state';
import { profileKeyFor } from '@/lib/profile-key';
import { plainName, quotedName } from '@/lib/setup-text';
import { UNDO_LABEL } from '@/lib/undo-copy';
import { DropZone } from '../intent/drop-zone';
import { SetupPlaces, type PlaceSave, type SetupPlace } from './setup-places';

/** What is known of the saves online. */
export interface CloudSaves {
  state: 'looking' | 'known' | 'unreachable';
  items: readonly BackupListItem[];
}

export interface SetupStartProps {
  profiles: DiscoveredProfile[];
  recentlyImportedProfile?: DiscoveredProfile | null;
  /** The folder of the saves, in words. */
  folder?: string | null;
  profilesReadError?: string | null;
  profilesFolderMissing?: boolean;
  /** Another run or an import is on. */
  blocked: boolean;
  importing: boolean;
  /** A save that still comes from online, after the person went on. Another one has to wait for it. */
  fetching?: string | null;
  /** A save that came from online after the person went on. */
  landed?: string | null;
  /** Endstate still ends a look that nobody waits for any more. */
  finishing?: boolean;
  nativeDragAccepted: boolean;
  onSelect: (profile: DiscoveredProfile) => void;
  onInspect: (profile: DiscoveredProfile) => void;
  onDelete: (path: string, displayName: string) => void;
  onFileDrop: (files: File[]) => void;
  onUnsupportedFiles: (fileNames: string[]) => void;
  onBrowse?: () => void;
  onOpenFolder: () => void;
  onRefresh: () => Promise<unknown>;
  onUndo?: () => void;
  // The place online.
  cloudIndex?: Map<string, BackupListItem>;
  cloudKnown: boolean;
  cloudSupported: boolean;
  cloudProvider?: 'endstate-cloud' | 'self-hosted' | 'unknown';
  signedIn: boolean;
  subscription?: SubscriptionStatus;
  cloudSaves?: CloudSaves;
  onOpenCloud?: () => void;
  onOpenCloudSave?: (backupId: string) => void;
  onPush?: (path: string, name: string) => void;
}

const nameOf = (profile: DiscoveredProfile): string => plainName(profile.displayName, profile.name) || profile.name;

/** The first step: where the setup comes from. */
export function SetupStart(props: SetupStartProps) {
  const { profiles, recentlyImportedProfile, folder, profilesReadError, profilesFolderMissing, blocked, importing, cloudProvider, signedIn, cloudSaves, onOpenCloud, onOpenCloudSave, onPush, onUndo } = props;
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try { await props.onRefresh(); } finally { setRefreshing(false); }
  };
  const canPush = signedIn && !!onPush && (cloudProvider === 'self-hosted' || props.subscription === 'active');
  const service = cloudProvider === 'self-hosted' ? 'Self-hosted backup' : cloudProvider === 'endstate-cloud' ? 'Endstate Cloud' : 'Online backup';

  const saveOf = (profile: DiscoveredProfile): PlaceSave => {
    // A list belongs to one signed-in account, so it says nothing until the app knows that it is the list of this one.
    const online = props.cloudKnown ? props.cloudIndex?.get(profileKeyFor(profile)) : undefined;
    const isAway = profile.availability === 'online-only';
    // A save file that the engine does not take: the row stays, says why, and can only be deleted.
    const { problem } = profile;
    const name = nameOf(profile);
    return {
      key: profile.path, testId: profile.name, name, isNew: recentlyImportedProfile?.path === profile.path,
      detail: (
        <>
          {isAway && <span className="block">Only online. Make it available on this computer in your sync app first.</span>}
          {!!problem && <span className="block [overflow-wrap:anywhere]">{problem}</span>}
          {!!profile.displayName && profile.displayName !== profile.name && <span className="block [overflow-wrap:anywhere]">{plainName(profile.name)}</span>}
          {online && <ProfileCloudBadge cloudEntry={online} variant="detailed" testId={`profile-card-${profile.name}-cloud-badge`} />}
        </>
      ),
      onOpen: isAway || problem || blocked ? undefined : () => props.onSelect(profile),
      actions: isAway || blocked ? [] : problem ? [
        { id: 'delete', label: 'Delete it', danger: true, onPress: () => props.onDelete(profile.path, profile.displayName || profile.name) },
      ] : [
        { id: 'inside', label: 'See what is inside', onPress: () => props.onInspect(profile) },
        ...(!online && canPush ? [{ id: 'push', label: cloudProvider === 'endstate-cloud' ? 'Copy it to Endstate Cloud' : cloudProvider === 'self-hosted' ? 'Copy it to your own service' : 'Copy it online', onPress: () => onPush!(profile.path, profile.displayName || profile.name) }] : []),
        { id: 'delete', label: 'Delete it', danger: true, onPress: () => props.onDelete(profile.path, profile.displayName || profile.name) },
      ],
    };
  };

  const isNew = ({ path }: DiscoveredProfile) => path === recentlyImportedProfile?.path;
  const here: SetupPlace = {
    id: 'here', icon: Monitor, title: 'This computer', note: folder ?? undefined,
    // What the person just opened comes first, so that nobody has to look for it.
    saves: [...profiles.filter(isNew), ...profiles.filter((profile) => !isNew(profile))].map(saveOf),
    empty: profilesReadError ?? (profilesFolderMissing ? 'The folder for your saves is not there yet. Your first save makes it.' : 'No saves here yet'),
    failed: !!profilesReadError,
  };
  const items = cloudSaves?.state === 'known' ? cloudSaves.items : [];
  const cloud: SetupPlace = {
    id: 'cloud', icon: Cloud, title: service,
    note: !signedIn ? 'You are not signed in' : undefined,
    saves: signedIn && onOpenCloudSave ? items.map((item) => ({
      key: item.id, name: plainName(item.name) || item.id, detail: `Saved ${formatRelativeTime(item.updatedAt)}`,
      onOpen: blocked || props.fetching ? undefined : () => onOpenCloudSave(item.id),
    })) : [],
    looking: signedIn && cloudSaves?.state === 'looking',
    empty: !signedIn ? undefined : cloudSaves?.state === 'unreachable' ? 'Endstate can’t reach it now' : 'No saves here yet',
    action: onOpenCloud && (!signedIn || cloudSaves?.state === 'unreachable') ? { label: signedIn ? 'Open it' : 'Sign in', onPress: onOpenCloud } : undefined,
  };

  const places = props.cloudSupported && onOpenCloud ? [here, cloud] : [here];

  return (
    <SetupPlaces places={places}>
      {/* As wide as the places above it. */}
      <div className={cn('mx-auto mt-3 lg:mt-4', places.length === 1 ? 'max-w-[520px]' : 'max-w-[940px]')}>
        {importing && <p role="status" data-testid="profile-import-progress" className="mb-2 text-center text-[14px] font-medium">Opening the file</p>}
        {!importing && (props.fetching || props.finishing || props.landed) && (
          <p role="status" className="mb-2 break-words text-center text-[14px] font-medium">
            {props.finishing ? 'Endstate still ends the last look. Then you can choose a save.'
              : props.fetching ? `${quotedName(props.fetching)} still comes to this computer. You find it here then.` : `${quotedName(props.landed)} is on this computer now`}
          </p>
        )}
        <DropZone onFileDrop={props.onFileDrop} onUnsupportedFiles={props.onUnsupportedFiles} onBrowse={props.onBrowse} disabled={blocked} nativeDragAccepted={props.nativeDragAccepted} />
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-1 lg:mt-4">
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground" onClick={props.onOpenFolder}><FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />Open the folder</Button>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground" onClick={() => void refresh()} disabled={refreshing || blocked}><RefreshCw className={refreshing ? 'h-3.5 w-3.5 animate-spin motion-reduce:animate-none' : 'h-3.5 w-3.5'} aria-hidden="true" />Look again</Button>
        {onUndo && <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground" onClick={onUndo} disabled={blocked}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />{UNDO_LABEL}</Button>}
      </div>
    </SetupPlaces>
  );
}
