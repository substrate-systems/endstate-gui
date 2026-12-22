# Releasing endstate-gui

## How releases fire automatically

1. Conventional commits land on `main` (e.g. `feat:`, `fix:`).
2. `release-please-action` (in `.github/workflows/release-please.yml`) opens or updates a release PR titled `chore(main): release gui X.Y.Z`.
3. Merging that PR creates tag `gui-vX.Y.Z` and a GitHub Release with the changelog.
4. The `build` job of the same workflow runs on `windows-latest`:
   - Checks out the commit the run started on (`github.sha`), which is the release commit. The Linux job builds the same commit.
   - Reads `ENGINE_VERSION` at the repo root.
   - Verifies `vX.Y.Z` release exists on [`substrate-systems/endstate`](https://github.com/substrate-systems/endstate/releases).
   - Downloads `endstate.exe` and `endstate.exe.sha256` from that release.
   - Verifies the SHA-256, places the binary at the Tauri sidecar location.
   - Builds the `.msi` and `.exe` with the command that `bundle-check` runs. This step gets no secret.
   - Signs them with `scripts/sign-installers.mjs`. Only this step gets the updater signing key.
   - Calls `tauri-apps/tauri-action` to upload the installers, their `.sig` files and `latest.json` to the draft GitHub release. The action's own build command is replaced by `sign-installers.mjs --check`, which fails when an installer has no signature.
5. The `build-linux` job starts after `build` and calls `.github/workflows/release-linux.yml` on `ubuntu-22.04`. It builds, signs and uploads the AppImage, deb and rpm in the same three steps, into the same draft release, with their `latest.json` entries. Only after that upload does it audit the packages and run the installed-package checks (`linux-package-lifecycle.yml`). The deb is installed on Ubuntu, upgraded from an older build and removed. The rpm is installed on Fedora, reinstalled and removed, and no rpm upgrade is checked, because no older rpm exists to upgrade from. A failed audit or check fails the job, so `publish` never runs and the release stays a draft. The job runs after `build` because each build rewrites `latest.json` from the copy on the release.
6. The `publish` job runs `scripts/verify-release-assets.mjs` for both platforms: every installer, its `.sig` asset and its `latest.json` entry must be present, and every signature must verify against the updater public key. Only then does it publish the release. If any job fails, `hold-on-failure` keeps the release a draft and out of Latest.

Every action from another repository is named by its commit hash in the release workflows, the bundle check and the shared actions, with the tag in a comment. To update one, look up the new commit of that tag and change both. `npm run test:ci-policy` fails on an action that is named by a tag.

## Rehearsing the Linux release without publishing

`release-rehearsal.yml` builds, signs and verifies the Linux packages with the same `release-linux.yml` that the release calls, in a draft release on a throwaway `gui-rehearsal-*` tag. It first copies the latest published release's Windows installers, signatures and three `latest.json` entries into the draft, so the Linux build merges into a real Windows `latest.json`. It then runs `verify-release-assets.mjs` for both platforms, as `publish` does, which includes the Windows minisign verification. It deletes the draft and its tag at the end, also after a failure, and has no publish step. The seeded Windows assets must carry the version of the tree under test, so run it from a branch cut from the commit of the latest release.

```bash
gh workflow run release-rehearsal.yml --repo substrate-systems/endstate-gui --ref <branch>
```

### What only a real release runs

The rehearsal does not run the `build` job, the `publish` job, the App token that `publish` mints, or `hold-on-failure`, and it does not run the Windows and Linux jobs in one workflow run. Only a real release runs that combined path. If a job fails, `hold-on-failure` keeps the release a draft and the updater keeps serving the previous release.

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

The `workflow_dispatch` trigger on `release-please.yml` (input: `tag_name`) is the one-stop manual handle. The `release-please` job will no-op when no new release is needed; the `build`, `build-linux` and `publish` jobs run anyway because of the `workflow_dispatch` arm of their `if:` conditions. A dispatch builds the commit of the ref it runs on. From `main`, the default, it rebuilds the tag with `main`'s current code and `ENGINE_VERSION` pin, which can be newer than the commit the tag was cut from. To rebuild what the tag shipped, run it on the tag's ref (`gh workflow run release-please.yml --ref gui-vX.Y.Z -f tag_name=gui-vX.Y.Z`), which runs the workflow file as it was at that tag. `publish` always reads `main` to decide whether the tag becomes Latest.
