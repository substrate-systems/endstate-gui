import { useEffect, useRef, useState } from 'react';
import { Cloud, Monitor } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DiscoveredProfile } from '@/file-discovery';
import type { BackupListItem } from '@/types';
import { day } from '@/lib/manage-model';
import { profileKeyFor } from '@/lib/profile-key';
import { savedOn, type ContentsOf } from '@/lib/save-contents';
import { plainName, quotedName } from '@/lib/setup-text';
import { UNDO_LABEL } from '@/lib/undo-copy';
import { DropArea } from '../intent/drop-zone';
import { appCount } from './rows';
import { SetupPlaces, type PlaceSave, type SetupPlace, type SetupPlacesProps } from './setup-places';

/** What is known of the saves online. */
export interface CloudSaves {
  state: 'looking' | 'known' | 'unreachable';
  items: readonly BackupListItem[];
}

export interface SetupStartProps {
  profiles: DiscoveredProfile[];
  /** What to call each save, by its path. */
  names: ReadonlyMap<string, string>;
  contentsOf: ContentsOf;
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
  onSelect: (profile: DiscoveredProfile) => void;
  onDelete: (path: string, displayName: string) => void;
  /** Shows what this save is, beside `button`. */
  onAbout: (profile: DiscoveredProfile, button: HTMLElement) => void;
  onFileDrop: (files: File[]) => void;
  onUnsupportedFiles: (fileNames: string[]) => void;
  /** Why the files that the person just gave were not taken. */
  refusedFiles?: readonly string[];
  tooOld?: SetupPlacesProps['tooOld'];
  /** What to say of the files that were just added. */
  addedFiles?: readonly string[];
  /** This page is there to say why, and after it another way has to. */
  onSaysRefused?: (says: boolean) => void;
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
  cloudSaves?: CloudSaves;
  /** Those that the person deleted, until the list is read again. */
  deletingCloudSaves?: readonly string[];
  onOpenCloud?: () => void;
  onOpenCloudSave?: (backupId: string) => void;
  onAboutCloud?: (save: BackupListItem, button: HTMLElement) => void;
}

/** An engine may leave the number of apps out. */
const isCount = (count: number | undefined): count is number => Number.isInteger(count) && count! >= 0;

/** The first step: where the setup comes from. */
export function SetupStart(props: SetupStartProps) {
  const { profiles, recentlyImportedProfile, folder, profilesReadError, profilesFolderMissing, blocked, importing, cloudProvider, signedIn, cloudSaves, onOpenCloud, onOpenCloudSave, contentsOf } = props;
  const now = new Date();
  const [refreshing, setRefreshing] = useState(false);
  const { onSaysRefused } = props;
  useEffect(() => {
    onSaysRefused?.(true);
    return () => onSaysRefused?.(false);
  }, [onSaysRefused]);
  const refresh = async () => {
    setRefreshing(true);
    try { await props.onRefresh(); } finally { setRefreshing(false); }
  };
  // A file can come into the folder while the person is in another window.
  const again = useRef(refresh);
  again.current = refresh;
  useEffect(() => {
    if (blocked) return;
    const look = () => void again.current();
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  }, [blocked]);
  const service = cloudProvider === 'self-hosted' ? 'Self-hosted backup' : cloudProvider === 'endstate-cloud' ? 'Endstate Cloud' : 'Online backup';

  const saveOf = (profile: DiscoveredProfile): PlaceSave => {
    // A list belongs to one signed-in account, so it says nothing until the app knows that it is the list of this one.
    const online = props.cloudKnown ? props.cloudIndex?.get(profileKeyFor(profile)) : undefined;
    const isAway = profile.availability === 'online-only';
    // A save file that the engine does not take: the row stays, says why, and can only be deleted.
    const { problem } = profile;
    const contents = contentsOf(profile);
    const isOpen = !isAway && !problem && !importing && (!blocked || !!props.finishing);
    const facts = profile.locked ? ['Locked', profile.modified !== undefined && `from ${day(new Date(profile.modified).toISOString(), now)}`].filter(Boolean).join(', ') : contents ? [appCount(contents.apps.length), savedOn(contents, now)].filter(Boolean).join(', ') : '';
    return {
      key: profile.path, testId: profile.name, name: props.names.get(profile.path) ?? profile.name, isNew: recentlyImportedProfile?.path === profile.path,
      isLocked: profile.locked,
      apps: profile.locked ? undefined : contents === undefined ? null : contents?.apps,
      detail: (
        <>
          {isAway && <span className="block">Only online. Make it available on this computer in your sync app first.</span>}
          {!!problem && <span className="block [overflow-wrap:anywhere]">{problem}</span>}
          {!isAway && !problem && (
            // It keeps its place while Endstate still reads the file.
            <span className="block min-h-[1.375em]">
              {facts}{online && <span data-testid={`profile-card-${profile.name}-cloud-badge`}>{facts ? ', backed up' : 'Backed up'} {day(online.updatedAt, now)}</span>}
            </span>
          )}
        </>
      ),
      // Its look waits for the end of the last one, and the person does not.
      onOpen: isOpen ? () => props.onSelect(profile) : undefined,
      onAbout: isOpen ? (button) => props.onAbout(profile, button) : undefined,
      action: problem && !isAway && !blocked ? { id: 'delete', label: 'Delete it', danger: true, onPress: () => props.onDelete(profile.path, profile.displayName || profile.name) } : undefined,
    };
  };

  const isNew = ({ path }: DiscoveredProfile) => path === recentlyImportedProfile?.path;
  const hereWith = (choose: () => void): SetupPlace => ({
    id: 'here', icon: Monitor, title: 'This computer', note: folder ?? (profilesFolderMissing ? undefined : 'Open the folder'),
    openNote: profilesFolderMissing ? undefined : { label: folder ? `${folder}. Open the folder` : 'Open the folder', onPress: props.onOpenFolder },
    // What the person just opened comes first, so that nobody has to look for it.
    saves: [...profiles.filter(isNew), ...profiles.filter((profile) => !isNew(profile))].map(saveOf),
    empty: profilesReadError ?? 'Nothing here yet',
    failed: !!profilesReadError,
    retry: profilesReadError ? { label: 'Look again', onPress: () => void refresh(), disabled: refreshing || blocked } : undefined,
    action: { label: 'Open another file', onPress: choose, disabled: blocked },
  });
  const items = cloudSaves?.state === 'known' ? cloudSaves.items : [];
  const cloud: SetupPlace = {
    id: 'cloud', icon: Cloud, title: service,
    note: signedIn ? 'Signed in as you' : 'Not signed in',
    saves: signedIn && onOpenCloudSave ? items.map((item) => ({
      key: item.id, name: plainName(item.name) || item.id, detail: props.deletingCloudSaves?.includes(item.id) ? <span role="status">Deleting</span> : isCount(item.profile?.appCount) ? `${appCount(item.profile.appCount)}, saved ${day(item.updatedAt, now)}` : `Saved ${day(item.updatedAt, now)}`,
      onOpen: blocked || props.fetching || props.deletingCloudSaves?.includes(item.id) ? undefined : () => onOpenCloudSave(item.id),
      onAbout: props.onAboutCloud && ((button) => props.onAboutCloud!(item, button)),
    })) : [],
    looking: signedIn && cloudSaves?.state === 'looking',
    empty: !signedIn ? 'Sign in to see your saves' : cloudSaves?.state === 'unreachable' ? 'Endstate can’t reach it now' : 'Nothing here yet',
    action: onOpenCloud && (!signedIn || cloudSaves?.state === 'unreachable') ? { label: signedIn ? 'Open it' : 'Sign in', onPress: onOpenCloud } : undefined,
  };

  return (
    <DropArea onFileDrop={props.onFileDrop} onUnsupportedFiles={props.onUnsupportedFiles} onBrowse={props.onBrowse} disabled={blocked}>
      {(choose) => (
        <SetupPlaces places={props.cloudSupported && onOpenCloud ? [cloud, hereWith(choose)] : [hereWith(choose)]} refused={props.refusedFiles} tooOld={props.tooOld} added={props.addedFiles} again={{ onPress: choose, disabled: blocked }}>
          {importing && <p role="status" data-testid="profile-import-progress" className="mt-4 text-center text-[14px] font-medium">Opening the file</p>}
          {!importing && (props.fetching || props.finishing || props.landed) && (
            <p role="status" className="mt-4 break-words text-center text-[14px] font-medium">
              {props.finishing ? 'Endstate still ends the last look. You can already choose the next save.'
                : props.fetching ? `${quotedName(props.fetching)} still comes to this computer. You find it here then.` : `${quotedName(props.landed)} is on this computer now`}
            </p>
          )}
          {props.onUndo && <div className="mt-4 flex justify-center lg:mt-5"><Button variant="ghost" className="rounded-full text-[15px]" onClick={props.onUndo} disabled={blocked}>{UNDO_LABEL}</Button></div>}
        </SetupPlaces>
      )}
    </DropArea>
  );
}
