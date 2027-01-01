## Tasks

### Task 1: Types
**File**: `src/types.ts`
- [x] `features.schedule?: { supported: boolean; autoPush: boolean }` on `EndstateCapabilitiesData`
- [x] `ScheduleStatusData` (enabled, manifest, interval, time, autoPush, taskName, lastRun) matching `schedule status --json`
- [x] Nested last-run types: `ScheduleLastRun` (runId, timestampUtc, additive status marker, verify, autoBackup, error), `ScheduleLastRunVerify` (summary + drifted[]), `ScheduleDriftItem`, `ScheduleLastRunBackup`, `ScheduleLastRunError`, and additive `pendingUpload` truth (`pending`, artifact hash, stable outcome)
- [x] `ScheduleEnableData` / `ScheduleDisableData`

### Task 2: Schedule bridge
**File**: `src/lib/schedule-bridge.ts`
- [x] `scheduleEnable(settings, { manifest, time?, interval?, autoPush? })` → `schedule enable --manifest … [--interval …] [--time …] [--auto-push]`
- [x] `scheduleDisable(settings)` / `scheduleStatus(settings)`
- [x] `ScheduleCommandError` wrapping the engine error envelope (code/message/remediation)
- [x] `engineSupportsSchedule` / `engineSupportsScheduleAutoPush` probes (default FALSE when unknown)
- [x] `driftStateFromStatus` pure mapping → never-run / clean / drift / failing plus fail-closed local-only, upload-pending, sign-in-required, and upload-failed states

### Task 3: Settings persistence
**File**: `src/settings.ts`
- [x] `scheduleEnabled` (false), `scheduleTime` ('09:00'), `scheduleAutoPush` (false), `scheduleManifestPath` (null) with defaults + migration literals updated

### Task 4: Settings card
**File**: `src/components/app/settings/continuous-protection-setting.tsx`
- [x] Main toggle "Check this computer for drift daily" + time input (default 09:00)
- [x] Disabled-with-hint "Save this computer first" when no saved capture; turning OFF always allowed
- [x] Sub-toggle "Upload the saved setup to Endstate Cloud" rendered only when available

### Task 5: App wiring
**File**: `src/App.tsx`
- [x] Capability handshake: `scheduleSupported` / `scheduleAutoPushCapable` from capabilities; `schedule status` fetch when supported
- [x] Launch self-heal: persisted enabled preference → idempotent `schedule enable` re-assert
- [x] Handlers: toggle (enable/disable), time change, auto-push change — each re-asserts and refreshes status
- [x] Save-to-file records `scheduleManifestPath` and re-points an active schedule
- [x] "Scheduled setup checks" card rendered adjacent to Automatic backup, gated on `scheduleSupported`
- [x] The lines of `scheduleNotices()` passed to `IntentLanding`

### Task 6: Lines on the start screen
**File**: `src/lib/schedule-notices.ts`, `src/components/app/intent/intent-landing.tsx`
- [x] One line for each fact below the doors, and none hides another
- [x] "The daily check found N changes" (pluralised), and "The daily check did not finish" after a run that failed
- [x] Nothing without a daily run, and nothing after a run that found and left nothing

### Task 7: Tests
- [x] `src/lib/schedule-bridge.test.ts` — CLI args, error wrapping, capability gating, status→UI mapping (never-run/clean/drift/failed/disabled)
- [x] `src/components/app/settings/continuous-protection-setting.test.tsx` — toggle consent, hint gating, sub-toggle availability, busy state
- [x] `src/lib/schedule-notices.test.ts` — the line for each state, and several lines at once
- [x] `src/settings.test.ts` — schedule field defaults, round-trip, legacy-blob defaulting, migration preservation

### Task 8: Contract review fixes (bundle baseline)
- [x] `src/lib/schedule-bridge.ts` — direct bundle baselines require the additive `features.schedule.bundleManifestSupported` capability
- [x] `src/App.tsx` — bundle save/re-pointing and boot self-heal fail closed against schedule-capable engines that lack that capability
- [x] `src/lib/schedule-bridge.test.ts` — old schedule-capable and current bundle-capable baseline invariants
- [x] `docs/ux-language.md` — the words of the lines below the doors
