import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithProviders, screen, waitFor, within } from "../../../test/test-utils";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { aboutSave } from "../../../test/setup-flow";
import { SetupFlow } from "./setup-flow";
import type { DiscoveredProfile } from "../../../file-discovery";
import type { ProfileInspectionData } from "@/types";

const profiles: DiscoveredProfile[] = [
  {
    name: "work-laptop",
    path: "C:\\Setups\\work-laptop\\manifest.jsonc",
    displayName: "Work Laptop",
  },
];

const contents: ProfileInspectionData = {
  profile: {
    name: "work-laptop",
    capturedAt: null,
    manifestVersion: 2,
    manifestPath: profiles[0].path,
  },
  summary: {
    appCount: 1,
    settingsRowCount: 1,
    verifiedSettingsAppCount: 1,
    unidentifiedSettingsRowCount: 0,
  },
  apps: [
    {
      id: "app:vlc:1",
      manifestAppId: "vlc",
      displayName: "VLC media player",
      packageRefs: ["VideoLAN.VLC"],
      hasSettings: true,
    },
  ],
  settingsApps: [
    {
      id: "settings:vlc",
      displayName: "VLC media player",
      associationStatus: "included",
      ownerId: "app:vlc:1",
      appId: "app:vlc:1",
      appIncluded: true,
      packageRefs: ["VideoLAN.VLC"],
      moduleIds: ["apps.vlc"],
      candidateAppIds: ["app:vlc:1"],
      capturedEntryCount: 1,
    },
  ],
  warnings: [],
};

const baseProps = {
  profiles,
  onBack: vi.fn(),
  onOpenProfilesFolder: vi.fn(),
  onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(),
  onUnsupportedFiles: vi.fn(),
  onDeleteProfile: vi.fn(),
  isRunning: false,
  setupProgress: null,
  liveAppEvents: [],
  onPreview: vi.fn(),
  onApply: vi.fn(),
  profileInspectionSupported: true,
  onInspectProfile: vi.fn().mockResolvedValue(contents),
};

const INSIDE = "See what is inside";

describe("SetupFlow: see what is inside a save", () => {
  beforeEach(() => vi.clearAllMocks());

  it("inspects the exact manifest without opening the setup", async () => {
    renderWithProviders(<SetupFlow {...baseProps} />);
    await aboutSave("work-laptop", INSIDE);
    const dialog = await screen.findByRole("dialog", { name: "What's inside" });
    expect(within(within(dialog).getByRole("tabpanel")).getByText("VLC media player")).toBeVisible();
    expect(baseProps.onInspectProfile).toHaveBeenCalledWith(profiles[0].path);
    expect(baseProps.onPreview).not.toHaveBeenCalled();
    expect(baseProps.onApply).not.toHaveBeenCalled();
  });

  it.each(["{Enter}", " "])("opens with the keyboard alone (%s)", async (key) => {
    const user = userEvent.setup();
    renderWithProviders(<SetupFlow {...baseProps} />);
    screen.getByRole("button", { name: "More about Work Laptop" }).focus();
    await user.keyboard(key);
    const inside = await screen.findByRole("button", { name: INSIDE });
    while (document.activeElement !== inside) await user.tab();
    await user.keyboard(key);
    expect(await screen.findByRole("dialog", { name: "What's inside" })).toBeVisible();
    await waitFor(() => expect(baseProps.onInspectProfile).toHaveBeenCalledWith(profiles[0].path));
    expect(baseProps.onPreview).not.toHaveBeenCalled();
  });

  it("says that an older engine cannot look inside, and does not ask it", async () => {
    const onInspectProfile = vi.fn();
    renderWithProviders(<SetupFlow {...baseProps} profileInspectionSupported={false} onInspectProfile={onInspectProfile} />);
    await aboutSave("work-laptop", INSIDE);
    expect(await screen.findByText("Update Endstate to inspect app settings accurately")).toBeVisible();
    expect(onInspectProfile).not.toHaveBeenCalled();
  });

  it("shows a save whose file is only online, with what to do first and nothing to press", () => {
    renderWithProviders(<SetupFlow {...baseProps} profiles={[{ ...profiles[0], availability: "online-only" }]} />);
    const card = within(screen.getByTestId("profile-card-work-laptop"));
    expect(card.getByText("Only online. Make it available on this computer in your sync app first.")).toBeVisible();
    expect(card.queryByRole("button")).toBeNull();
  });

  it("shows a save file that the engine refuses, with the message below its name and only a way to delete it", async () => {
    const refused: DiscoveredProfile = { name: "broken.endstate", path: "C:\\Setups\\broken.endstate", problem: "The stand-in engine does not take this file." };
    renderWithProviders(<SetupFlow {...baseProps} profiles={[refused]} />);
    const card = within(screen.getByTestId("profile-card-broken.endstate"));
    expect(card.getByText("broken.endstate")).toBeVisible();
    expect(card.getByText("The stand-in engine does not take this file.")).toBeVisible();
    expect(card.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["More about broken.endstate"]);
    expect(baseProps.onPreview).not.toHaveBeenCalled();

    await userEvent.click(card.getByRole("button"));
    expect(screen.queryByRole("button", { name: INSIDE })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Delete it" }));
    expect(baseProps.onDeleteProfile).toHaveBeenCalledWith(refused.path, refused.name);
  });

  it.each([
    "The engine of Endstate is too old for save files. Update Endstate.",
    "The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings.",
  ])("shows on the row of a save file that the engine is too old for it: %s", (sentence) => {
    renderWithProviders(<SetupFlow {...baseProps} profiles={[{ name: "work.zip", path: "C:\\Setups\\work.zip", problem: sentence }]} />);
    expect(within(screen.getByTestId("profile-card-work.zip")).getByText(sentence)).toBeVisible();
  });
});
