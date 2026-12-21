# Releasing endstate-gui

## How releases fire automatically

1. Conventional commits land on `main` (e.g. `feat:`, `fix:`).
2. `release-please-action` (in `.github/workflows/release-please.yml`) opens or updates a release PR titled `chore(main): release gui X.Y.Z`.
3. Merging that PR creates tag `gui-vX.Y.Z` and a GitHub Release with the changelog.
4. The `build` job of the same workflow runs on `windows-latest`:
   - Reads `ENGINE_VERSION` at the repo root.
   - Verifies `vX.Y.Z` release exists on [`substrate-systems/endstate`](https://github.com/substrate-systems/endstate/releases).
   - Downloads `endstate.exe` and `endstate.exe.sha256` from that release.
   - Verifies the SHA-256, places the binary at the Tauri sidecar location.
   - Calls `tauri-apps/tauri-action@v0` to build, sign, and upload `.msi`, `.exe`, and `latest.json` to the draft GitHub release.
5. The `build-linux` job starts after `build` and calls `.github/workflows/release-linux.yml` on `ubuntu-22.04`. It builds and signs the AppImage, deb and rpm into the same draft release, adds their entries to `latest.json`, audits the packages, then installs the deb on Ubuntu and the rpm on Fedora (`linux-package-lifecycle.yml`). It runs after `build` because each build rewrites `latest.json` from the copy on the release.
6. The `publish` job runs `scripts/verify-release-assets.mjs` for both platforms: every installer, its `.sig` asset and its `latest.json` entry must be present, and every signature must verify against the updater public key. Only then does it publish the release. If any job fails, `hold-on-failure` keeps the release a draft and out of Latest.

## Rehearsing the Linux release without publishing

`release-rehearsal.yml` builds, signs and verifies the Linux packages with the same `release-linux.yml` that the release calls, in a draft release on a throwaway `gui-rehearsal-*` tag. It deletes the draft and its tag at the end, also after a failure, and has no publish step.

```bash
gh workflow run release-rehearsal.yml --repo substrate-systems/endstate-gui --ref <branch>
```

## The engine pin contract

`ENGINE_VERSION` (a single line at the repo root, e.g. `2.1.0`) must reference a `substrate-systems/endstate` release that has **both** `endstate.exe` and `endstate.exe.sha256` attached. The build will fail at the download step if either is missing.

Two guards enforce this contract:

- **`engine-drift-check.yml`** (daily cron): refuses to open the auto-bump PR when the latest engine release lacks required assets.
- **`verify-engine-pin.yml`** (PR check on `ENGINE_VERSION` changes): fails the PR check on any change to `ENGINE_VERSION` that points at a binary-less engine release. Make this a required status check in branch protection so it actually blocks merges.

## What to do if a release ships without installers

Symptom: a `gui-vX.Y.Z` release page has only "Source code (zip/tar.gz)" — no `.msi`/`.exe`/`latest.json`.

Diagnose:

```bash
gh run list --workflow=release-please.yml --limit 5
gh run view <run-id> --log-failed | head -100
```

The most common cause is the engine pin pointing at a release without binaries. Fix in `substrate-systems/endstate`:

```bash
# Build the engine binary at the pinned tag, then:
gh release upload v<VERSION> endstate.exe endstate.exe.sha256 \
  --repo substrate-systems/endstate --clobber
gh release view v<VERSION> --repo substrate-systems/endstate \
  --json assets --jq '.assets[].name'   # confirm both files listed
```

Then re-trigger this repo's build (no re-tagging needed):

```bash
gh workflow run release-please.yml \
  --repo substrate-systems/endstate-gui \
  --ref main \
  --field tag_name=gui-v<VERSION>
gh run watch --repo substrate-systems/endstate-gui
```

Confirm assets:

```bash
gh release view gui-v<VERSION> --json assets --jq '.assets[].name'
# Expect: Endstate_X.Y.Z_x64-setup.exe, Endstate_X.Y.Z_x64_en-US.msi, Endstate_X.Y.Z_amd64.AppImage, Endstate_X.Y.Z_amd64.deb, Endstate-X.Y.Z-1.x86_64.rpm, latest.json, .sig files
```

## Manual re-trigger reference

The `workflow_dispatch` trigger on `release-please.yml` (input: `tag_name`) is the one-stop manual handle. The `release-please` job will no-op when no new release is needed; the `build`, `build-linux` and `publish` jobs run anyway because of the `workflow_dispatch` arm of their `if:` conditions. Use the same command to rebuild any past tag against its current `ENGINE_VERSION` pin.
