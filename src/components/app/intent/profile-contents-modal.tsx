/** Read-only profile inventory, authored by the engine's `profile inspect` command. */

import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailsDisclosure } from "@/components/ui/details-disclosure";
import { Input } from "@/components/ui/input";
import type {
  ProfileInspectionData,
  ProfileInspectionSettingsApp,
} from "@/types";
import { inventoryOf } from "@/lib/profile-packages";
import { oneLine, plainName } from "@/lib/setup-text";
import { packageCountPhrases, type SourceInventory } from "@/lib/source-inventory";
import {
  NON_APP_SETTINGS_KINDS,
  SETTINGS_GROUP_COPY,
  countSettingsPhrase,
  settingsKind,
  type SettingsKind,
} from "@/lib/settings-kind";

type NonAppSettingsKind = Exclude<SettingsKind, "app">;
type ProfileContentsTab = "apps" | "settings" | "packages" | NonAppSettingsKind;

const EMPTY_QUERIES: Record<ProfileContentsTab, string> = {
  apps: "",
  settings: "",
  packages: "",
  windows: "",
  desktop: "",
  other: "",
};

/**
 * A settings row belongs to no app only when every module it carries is of a
 * non-app tier. The engine reports such a row as `unresolved`, which here is
 * not a failed association: there is no app to associate.
 */
function settingsRowKind(row: ProfileInspectionSettingsApp): SettingsKind {
  const kinds = new Set(row.moduleIds.map(settingsKind));
  if (kinds.size === 0 || kinds.has("app")) return "app";
  const [kind] = kinds;
  return kinds.size === 1 ? kind : "other";
}

interface ProfileContentsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Absolute path to the profile's manifest. */
  profilePath: string;
  /** The name the profile card shows. */
  profileDisplayName: string;
  /** Advertised by the current capabilities envelope. */
  profileInspectionSupported?: boolean;
  /** One-shot read-only engine inspection supplied by App. */
  onInspectProfile?: (manifestPath: string) => Promise<ProfileInspectionData>;
  /**
   * The native packages that the app read in a plain setup file. Null means that it read none: a
   * save file is not opened, and for it the packages are the ones that `profile inspect` names.
   */
  onReadPackages?: (manifestPath: string) => Promise<SourceInventory | null>;
}
function formatCaptured(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString();
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function defaultTab(contents: ProfileInspectionData, hasPackages: boolean): ProfileContentsTab {
  if (contents.apps.length > 0) return "apps";
  const kinds = new Set(contents.settingsApps.map(settingsRowKind));
  if (kinds.has("app")) return "settings";
  const nonApp = NON_APP_SETTINGS_KINDS.find((kind) => kinds.has(kind));
  if (nonApp) return nonApp;
  return hasPackages ? "packages" : "apps";
}

/** One row per listed package, in the manifest's order. */
function flattenPackages(inventory: SourceInventory | null): Array<{ manager: string; name: string }> {
  return Object.entries(inventory ?? {}).flatMap(([manager, names]) => names.map((name) => ({ manager, name: plainName(name) })));
}

function rowMatches(query: string, values: string[]): boolean {
  const needle = query.trim().toLowerCase();
  return (
    !needle ||
    values.some((value) => value.toLowerCase().includes(needle))
  );
}

function settingsAssociationCopy(
  row: ProfileInspectionSettingsApp,
): string | null {
  if (row.associationStatus === "not_in_profile") return "App not included";
  if (
    row.associationStatus === "ambiguous" ||
    row.associationStatus === "unresolved"
  ) {
    return "Association could not be identified";
  }
  return null;
}

export function ProfileContentsModal({
  open,
  onOpenChange,
  profilePath,
  profileDisplayName,
  profileInspectionSupported = false,
  onInspectProfile,
  onReadPackages,
}: ProfileContentsModalProps) {
  const [contents, setContents] = useState<{
    profilePath: string;
    data: ProfileInspectionData;
    packages: SourceInventory | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ profilePath: string; message: string } | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileContentsTab>("apps");
  const [queries, setQueries] = useState(EMPTY_QUERIES);
  const requestId = useRef(0);
  const inspectRef = useRef(onInspectProfile);
  const readPackagesRef = useRef(onReadPackages);
  const tabId = useId();

  useEffect(() => {
    inspectRef.current = onInspectProfile;
    readPackagesRef.current = onReadPackages;
  }, [onInspectProfile, onReadPackages]);

  useEffect(() => {
    const currentRequest = ++requestId.current;
    setQueries(EMPTY_QUERIES);
    setContents(null);
    setError(null);
    setActiveTab("apps");

    if (!open || !profilePath) {
      setLoading(false);
      return;
    }

    if (!profileInspectionSupported || !inspectRef.current) {
      setLoading(false);
      return;
    }

    setLoading(true);
    // A package list that cannot be read is unknown, and shows nothing: it never fails the inspection.
    const packagesRead = readPackagesRef.current?.(profilePath).catch(() => null) ?? Promise.resolve(null);
    void Promise.all([inspectRef.current(profilePath), packagesRead])
      .then(([result, read]) => {
        if (requestId.current !== currentRequest) return;
        // What the app read in a plain setup file comes first. A save file is not opened, so the engine names its packages.
        const packages = read ?? inventoryOf(result.sourceInventory);
        setContents({ profilePath, data: result, packages });
        setActiveTab(defaultTab(result, flattenPackages(packages).length > 0));
      })
      .catch((err: unknown) => {
        if (requestId.current !== currentRequest) return;
        setError({
          profilePath,
          message: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        if (requestId.current === currentRequest) setLoading(false);
      });
  }, [open, profilePath, profileInspectionSupported]);

  const chooseTab = (tab: ProfileContentsTab, focus = false) => {
    setActiveTab(tab);
    if (focus) {
      document.getElementById(`${tabId}-${tab}-tab`)?.focus();
    }
  };

  // State updates happen after render. Keep a completed inspection tied to the
  // profile that requested it so a changed path cannot paint prior contents.
  const loadedContents = contents?.profilePath === profilePath ? contents.data : null;
  const loadedError = error?.profilePath === profilePath ? error.message : null;
  const appCount = loadedContents?.apps.length ?? 0;
  const loadedPackages = contents?.profilePath === profilePath ? contents.packages : null;
  const packageRows = flattenPackages(loadedPackages);
  const packageCounts = Object.fromEntries(
    Object.entries(loadedPackages ?? {}).map(([manager, names]) => [manager, names.length]),
  );
  const settingsRowsByKind: Record<SettingsKind, ProfileInspectionSettingsApp[]> = {
    app: [],
    windows: [],
    desktop: [],
    other: [],
  };
  for (const row of loadedContents?.settingsApps ?? []) {
    settingsRowsByKind[settingsRowKind(row)].push(row);
  }
  const settingsCount = settingsRowsByKind.app.length;
  const unidentifiedSettingsCount = settingsRowsByKind.app.filter(
    (row) => row.associationStatus === "ambiguous" || row.associationStatus === "unresolved",
  ).length;
  const nonAppGroups = NON_APP_SETTINGS_KINDS
    .map((kind) => ({ kind, rows: settingsRowsByKind[kind] }))
    .filter((group) => group.rows.length > 0);
  const tabs: Array<{ tab: ProfileContentsTab; label: string; searchLabel: string }> = [
    { tab: "apps", label: `Apps (${appCount})`, searchLabel: "Search apps" },
    { tab: "settings", label: `App settings (${settingsCount})`, searchLabel: "Search app settings" },
    ...(packageRows.length > 0
      ? [{ tab: "packages" as const, label: `Packages (${packageRows.length})`, searchLabel: "Search packages" }]
      : []),
    ...nonAppGroups.map(({ kind, rows }) => ({
      tab: kind,
      label: `${SETTINGS_GROUP_COPY[kind].heading} (${rows.length})`,
      searchLabel: `Search ${SETTINGS_GROUP_COPY[kind].plural}`,
    })),
  ];
  const filteredApps =
    loadedContents?.apps.filter((app) =>
      rowMatches(queries.apps, [app.displayName, ...app.packageRefs]),
    ) ?? [];
  const filteredPackages = packageRows.filter((row) =>
    rowMatches(queries.packages, [row.name, row.manager]),
  );
  const filteredSettings = settingsRowsByKind.app.filter((row) =>
    rowMatches(queries.settings, [
      row.displayName,
      ...row.packageRefs,
      ...row.moduleIds,
      ...row.candidateAppIds,
    ]),
  );
  const activeQuery = queries[activeTab];
  const activeSearchLabel =
    tabs.find((entry) => entry.tab === activeTab)?.searchLabel ?? "Search apps";

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const index = tabs.findIndex((entry) => entry.tab === activeTab);
    let nextIndex: number | null = null;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = tabs.length - 1;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    if (nextIndex === null) return;
    event.preventDefault();
    chooseTab(tabs[nextIndex].tab, true);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[80vh] flex flex-col gap-4">
        <DialogHeader className="flex-shrink-0 pr-8">
          <DialogTitle>What&apos;s inside</DialogTitle>
          <DialogDescription>
            {plainName(profileDisplayName, loadedContents?.profile.name) || "This save"}
            {loadedContents?.profile.capturedAt
              ? ` · captured ${formatCaptured(loadedContents.profile.capturedAt)}`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {!loading && !loadedError && !loadedContents && !profileInspectionSupported && (
          <p className="text-sm text-muted-foreground">
            Update Endstate to inspect app settings accurately
          </p>
        )}

        {loading && (
          <p
            className="flex items-center gap-2 py-6 text-sm text-muted-foreground"
            role="status"
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Reading this save…
          </p>
        )}

        {loadedError && (
          <div
            className="rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2"
            role="alert"
          >
            <p className="text-sm text-foreground">
              This save could not be read
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{loadedError}</p>
          </div>
        )}

        {loadedContents && !loading && !loadedError && (
          <div className="flex flex-1 min-h-0 flex-col gap-4 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {pluralize(appCount, "app", "apps")}
              </Badge>
              <Badge variant="secondary">
                {pluralize(settingsCount, "app setting", "app settings")}
              </Badge>
              <Badge variant="secondary">
                Settings for{" "}
                {pluralize(
                  loadedContents.summary.verifiedSettingsAppCount,
                  "app",
                  "apps",
                )}
              </Badge>
              {packageCountPhrases(packageCounts).map((phrase) => (
                <Badge key={phrase} variant="secondary">
                  {phrase}
                </Badge>
              ))}
              {nonAppGroups.map(({ kind, rows }) => (
                <Badge key={kind} variant="secondary">
                  {countSettingsPhrase(kind, rows.length)}
                </Badge>
              ))}
              {unidentifiedSettingsCount > 0 && (
                <span className="text-xs text-muted-foreground">
                  {pluralize(
                    unidentifiedSettingsCount,
                    "unidentified app settings row",
                    "unidentified app settings rows",
                  )}
                </span>
              )}
              {!loadedContents.profile.capturedAt && (
                <span className="text-xs text-muted-foreground">
                  No capture date recorded
                </span>
              )}
            </div>

            {loadedContents.warnings.some((warning) => warning.impact === "inventory_incomplete") && (
              <p
                className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm text-muted-foreground"
                role="status"
              >
                Endstate could not read everything in this file, so something can be missing here.
              </p>
            )}

            {appCount === 0 && settingsCount > 0 && (
              <p className="text-sm text-muted-foreground">
                This save has app settings but no apps
              </p>
            )}
            {appCount > 0 && settingsCount === 0 && (
              <p className="text-sm text-muted-foreground">
                This save has apps but no app settings
              </p>
            )}
            {appCount === 0 && settingsCount === 0 && packageRows.length === 0 && (
              <p className="text-sm text-muted-foreground">
                This save has no apps or app settings
              </p>
            )}

            <div
              className="flex flex-shrink-0 gap-1 border-b"
              role="tablist"
              aria-label="What this save holds"
            >
              {tabs.map(({ tab, label }) => (
                <Button
                  key={tab}
                  id={`${tabId}-${tab}-tab`}
                  type="button"
                  variant="ghost"
                  size="sm"
                  role="tab"
                  aria-selected={activeTab === tab}
                  aria-controls={`${tabId}-${tab}-panel`}
                  tabIndex={activeTab === tab ? 0 : -1}
                  onClick={() => chooseTab(tab)}
                  onKeyDown={handleTabKeyDown}
                  className={`rounded-none border-b-2 px-3 py-2 text-sm font-medium ${activeTab === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                >
                  {label}
                </Button>
              ))}
            </div>

            <Input
              type="search"
              aria-label={activeSearchLabel}
              placeholder={activeSearchLabel}
              value={activeQuery}
              onChange={(event) => {
                const value = event.target.value;
                setQueries((current) => ({ ...current, [activeTab]: value }));
              }}
              className="flex-shrink-0"
            />

            <div
              data-testid="profile-contents-scroll-region"
              className="min-h-0 flex-1 overflow-y-auto pr-1"
            >
              <div
                id={`${tabId}-apps-panel`}
                role="tabpanel"
                aria-labelledby={`${tabId}-apps-tab`}
                hidden={activeTab !== "apps"}
              >
                {filteredApps.length === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">
                    {queries.apps.trim()
                      ? `No apps match “${queries.apps.trim()}”`
                      : "This save has no apps"}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {filteredApps.map((app) => (
                      <li
                        key={app.id}
                        className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/40"
                      >
                        <span
                          className="min-w-0 break-words"
                        >
                          {app.displayName}
                        </span>
                        {app.hasSettings && (
                          <span className="flex-shrink-0 text-xs text-muted-foreground">
                            Settings included
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div
                id={`${tabId}-settings-panel`}
                role="tabpanel"
                aria-labelledby={`${tabId}-settings-tab`}
                hidden={activeTab !== "settings"}
              >
                {filteredSettings.length === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">
                    {queries.settings.trim()
                      ? `No app settings match “${queries.settings.trim()}”`
                      : "This save has no app settings"}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {filteredSettings.map((row) => (
                      <li
                        key={row.id}
                        className="rounded-md px-2 py-1.5 text-sm hover:bg-muted/40"
                      >
                        <p className="break-words">
                          {row.displayName}
                        </p>
                        {settingsAssociationCopy(row) && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {settingsAssociationCopy(row)}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div
                id={`${tabId}-packages-panel`}
                role="tabpanel"
                aria-labelledby={`${tabId}-packages-tab`}
                hidden={activeTab !== "packages"}
              >
                {filteredPackages.length === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">
                    No packages match “{queries.packages.trim()}”.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {filteredPackages.map((row, index) => (
                      <li
                        key={`${row.manager}:${row.name}:${index}`}
                        className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/40"
                      >
                        <span className="min-w-0 break-words">
                          {row.name}
                        </span>
                        <span className="flex-shrink-0 text-xs text-muted-foreground">
                          {row.manager}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {nonAppGroups.map(({ kind, rows }) => {
                const query = queries[kind].trim();
                const matches = rows.filter((row) =>
                  rowMatches(query, [row.displayName, ...row.moduleIds]),
                );
                return (
                  <div
                    key={kind}
                    id={`${tabId}-${kind}-panel`}
                    role="tabpanel"
                    aria-labelledby={`${tabId}-${kind}-tab`}
                    hidden={activeTab !== kind}
                  >
                    {matches.length === 0 ? (
                      <p className="py-4 text-sm text-muted-foreground">
                        {`No ${SETTINGS_GROUP_COPY[kind].plural} match “${query}”`}
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {matches.map((row) => (
                          <li
                            key={row.id}
                            className="rounded-md px-2 py-1.5 text-sm hover:bg-muted/40"
                          >
                            <p className="break-words">
                              {row.displayName}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}

              <DetailsDisclosure title="Configuration details" className="border-t pt-3">
                <dl className="space-y-2 text-xs text-muted-foreground">
                <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-2">
                  <dt>Manifest version</dt>
                  <dd className="font-mono">
                    {loadedContents.profile.manifestVersion}
                  </dd>
                </div>
                <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-2">
                  <dt>Path</dt>
                  <dd className="break-all font-mono">
                    {loadedContents.profile.manifestPath}
                  </dd>
                </div>
                {loadedContents.apps.map((app) =>
                  app.packageRefs.length > 0 ? (
                    <div key={app.id} className="border-t pt-2">
                      <dt className="font-medium text-foreground">{app.displayName}</dt>
                      <dd className="mt-1 break-all font-mono">{oneLine(app.packageRefs.join(", "))}</dd>
                    </div>
                  ) : null,
                )}
                {loadedContents.settingsApps.map((row) => (
                  <div
                    key={row.id}
                    className="border-t pt-2 first:border-t-0 first:pt-0"
                  >
                    <dt className="font-medium text-foreground">
                      {row.displayName}
                    </dt>
                    <dd className="mt-1 break-all font-mono">
                      {oneLine(row.moduleIds.join(", "))}
                    </dd>
                    {row.packageRefs.length > 0 && (
                      <dd className="mt-1 break-all font-mono">
                        {oneLine(row.packageRefs.join(", "))}
                      </dd>
                    )}
                    {row.candidateAppIds.length > 0 && (
                      <dd className="mt-1 break-all font-mono">
                        Candidates: {oneLine(row.candidateAppIds.join(", "))}
                      </dd>
                    )}
                    <dd className="mt-1">
                      {pluralize(
                        row.capturedEntryCount,
                        "captured entry",
                        "captured entries",
                      )}
                    </dd>
                  </div>
                ))}
                {loadedContents.warnings
                  .map((warning) => (
                    <div key={warning.code} className="border-t pt-2">
                      <dt className="font-medium text-foreground">
                        {oneLine(warning.code)}
                      </dt>
                      <dd>{oneLine(warning.message)}</dd>
                    </div>
                  ))}
                </dl>
              </DetailsDisclosure>
            </div>
          </div>
        )}

        <DialogFooter className="flex-shrink-0 pt-2">
          <Button onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
