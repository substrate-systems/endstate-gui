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
5. The `build-linux` job starts after `build` and calls `.github/workflows/release-linux.yml` on `ubuntu-22.04`. It builds, signs and uploads the deb and rpm in the same three steps, into the same draft release, with their `latest.json` entries. Only after that upload does it audit the packages and run the installed-package checks (`linux-package-lifecycle.yml`). The deb is installed on Ubuntu, upgraded from an older build and removed. The rpm is installed on Fedora, reinstalled and removed, and no rpm upgrade is checked, because no older rpm exists to upgrade from. A failed audit or check fails the job, so `publish` never runs and the release stays a draft. The job runs after `build` because each build rewrites `latest.json` from the copy on the release.
6. The `publish` job runs `scripts/verify-release-assets.mjs` for both platforms: every installer, its `.sig` asset and its `latest.json` entry must be present, and every signature must verify against the updater public key. `latest.json` must have the version of the tag, and no AppImage may be on the release, because it packs system libraries. Only then does it publish the release. If any job fails, `hold-on-failure` keeps the release a draft and out of Latest.

Every action from another repository is named by its commit hash in the release workflows, the bundle check and the shared actions, with the tag in a comment. To update one, look up the new commit of that tag and change both. `npm run test:ci-policy` fails on an action that is named by a tag.

## Before you merge the release PR: the rehearsal of a move

Merge the release PR only when the rehearsal of a move is green for its last commit. In it a hosted Windows computer is saved with the installed app, and a new Fedora computer is set up from that save. Merging publishes without another question, so nothing later asks for this.

No pull request requires the rehearsal, because it needs winget, Flathub and the Nix cache. The release PR does not start it by itself, and neither does a change to `src/` alone. Start it on the branch of the release PR:

```bash
repo=substrate-systems/endstate-gui
branch=release-please--branches--main--components--gui
gh workflow run bundle-check.yml --repo $repo --ref $branch
```

When the run is over, look at its result:

```bash
commit="$(gh api "repos/$repo/commits/$branch" --jq .sha)"
run="$(gh run list --repo $repo --workflow bundle-check.yml --event workflow_dispatch --commit "$commit" --limit 1 --json databaseId --jq '.[0].databaseId')"
gh run view "$run" --repo $repo --json jobs --jq '.jobs[] | select(.name | startswith("move-")) | "\(.name): \(.conclusion)"'
```

It must print exactly these two lines. `skipped`, `cancelled` or no line at all is not green, and a run that was started for an earlier commit does not count: when `main` moves on, the release PR gets a new commit, and the rehearsal has to run again.

```text
move-save-windows: success
move-set-up-fedora: success
```

When a job is red, the end of its log names the first step that failed, and the artifacts `move-windows` and `move-fedora` have the pictures and the engine's logs. A fault of winget, Flathub or the Nix cache is a reason to start it again, and never a reason to release without it.

## Right after the merge: the release text

The release starts as a draft with the changelog lines alone. Write the text for the people who use the app before you merge, in a file. After the `release-please` job made the draft, and before `publish` runs, put it there:

```bash
gh release edit gui-v<VERSION> --repo substrate-systems/endstate-gui --notes-file <file>
```

Say what is new, what a person must do before or after the update, and that Linux is a preview for as long as it is one.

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

The pull request that raises `ENGINE_VERSION` fails in `src/lib/engine-codes.test.ts` until the list of the engine's sentences is from that engine too. The daily job has no source of the engine, so write the list on the branch of that pull request, with a checkout of the engine at the new tag:

```bash
node scripts/engine-codes.mjs /path/to/endstate --write
npx vitest run src/lib/engine-codes.test.ts
node scripts/engine-codes.mjs --read CODE
```

The test names each code whose sentences changed. Read each one beside the words of the app, correct the words where they are not true for it, and only then run the last command with that code. So raising `ENGINE_VERSION` can cost a re-read of each sentence of the engine that changed since the last list.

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
# Expect: Endstate_X.Y.Z_x64-setup.exe, Endstate_X.Y.Z_x64_en-US.msi, Endstate_X.Y.Z_amd64.deb, Endstate-X.Y.Z-1.x86_64.rpm, latest.json, .sig files
```

## Manual re-trigger reference

The `workflow_dispatch` trigger on `release-please.yml` (input: `tag_name`) is the one-stop manual handle. The `release-please` job will no-op when no new release is needed; the `build`, `build-linux` and `publish` jobs run anyway because of the `workflow_dispatch` arm of their `if:` conditions. A dispatch builds the commit of the ref it runs on. From `main`, the default, it rebuilds the tag with `main`'s current code and `ENGINE_VERSION` pin, which can be newer than the commit the tag was cut from. To rebuild what the tag shipped, run it on the tag's ref (`gh workflow run release-please.yml --ref gui-vX.Y.Z -f tag_name=gui-vX.Y.Z`), which runs the workflow file as it was at that tag. `publish` always reads `main` to decide whether the tag becomes Latest.
