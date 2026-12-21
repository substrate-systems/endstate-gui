## Why

The `engine_run` host command has had no caller since the frontend moved to `endstate_exec` and `run_endstate_streaming`. It is the only code that sets the host's run-state mutex, so the One Run at a Time spec describes a guard that no run passes through. The real guard is the per-press latch in the frontend.

## What Changes

- Delete the `engine_run` command from the desktop host and from the dev bridge, with the streaming runner that only it used.
- Keep `engine_is_running`, which the dev bridge uses as its authenticated probe.
- Rewrite the One Run at a Time spec to state the guard that exists: one engine run starts per press.

## Capabilities

### New Capabilities

<!-- None. -->

### Modified Capabilities

- `one-run-at-a-time`: Replace the host-mutex requirements with the frontend latch requirement.

## Impact

- `src-tauri/src/lib.rs`, `src-tauri/src/engine_adapter.rs` and `src-tauri/engine-core/src/bridge.rs` lose the command and its runner.
- `e2e/real-engine/bridge-authentication.spec.ts` runs the engine through `run_endstate_streaming` to prove the authenticated event stream.
