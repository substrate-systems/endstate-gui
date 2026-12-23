## ADDED Requirements

### Requirement: A release publishes only when every platform's installers and updater entries verify

The release workflow SHALL build the Windows installers and the Linux AppImage, deb and rpm into one draft release, from the commit that the run started on, so both platforms build the same code. It SHALL publish that release only after one check of all platforms has passed. The Linux build SHALL start after the Windows build has finished, because each build rewrites `latest.json` from the copy on the release.

#### Scenario: Every platform is present and verified

- **WHEN** the Windows and Linux builds finish
- **THEN** the check SHALL require each installer and its `.sig` asset
- **AND** it SHALL require the `latest.json` keys `windows-x86_64`, `windows-x86_64-msi`, `windows-x86_64-nsis`, `linux-x86_64`, `linux-x86_64-appimage`, `linux-x86_64-deb` and `linux-x86_64-rpm`
- **AND** each entry SHALL name an installer that the release holds and carry its signature, which SHALL verify against the updater public key in `tauri.conf.json`
- **AND** the release SHALL then be published

#### Scenario: A Linux build fails

- **WHEN** the Linux build, its package audit or its installed-package check fails, the audit and the check running after the packages upload to the draft
- **THEN** the release SHALL stay a draft and SHALL NOT become Latest
- **AND** the updater SHALL keep serving the previous published release

#### Scenario: A rehearsal builds on a throwaway release

- **WHEN** a person runs the release rehearsal workflow
- **THEN** it SHALL build and sign the Linux packages with the same workflow that the release calls, in a draft release on a throwaway tag
- **AND** that draft SHALL first hold the Windows installers, signatures and updater entries of the latest published release, so the Linux entries merge into a real Windows `latest.json`
- **AND** it SHALL run the verification that the publish job runs, for both platforms
- **AND** it SHALL delete the draft release and its tag, also when a step fails
- **AND** it SHALL NOT publish anything

### Requirement: An updater entry downloads only from this release

The check before publication SHALL require that every `latest.json` entry names an `https` download address on GitHub, in this repository and under the tag of the release that it checks. A release with any other address SHALL stay a draft.

#### Scenario: An entry names another place

- **WHEN** an entry's address uses plain `http`, another host, another repository, another release tag, or a user name, port, query or fragment
- **THEN** the check SHALL fail and name that entry
- **AND** the release SHALL stay a draft

### Requirement: A release step holds only the secrets that it uses

The release workflows SHALL build, sign and upload in separate steps. Only the signing step SHALL receive the updater signing key, and the build step SHALL receive no secret and no token. No workflow SHALL hold a separate token for the public engine repository.

#### Scenario: A platform's installers are released

- **WHEN** a release builds the installers of Windows or Linux
- **THEN** the build SHALL run the command that the pull-request check runs for that platform
- **AND** the next step SHALL sign the finished installers and bind each signature to the app's version
- **AND** the upload SHALL fail if an installer has no signature

#### Scenario: A job checks out the source

- **WHEN** a job of a release workflow checks out a repository
- **THEN** the checkout SHALL leave no token in the working copy, except in a job that pushes a commit with the release App's token

### Requirement: Release workflows run other people's actions at a fixed commit

Every action from another repository that a release workflow, the bundle check or a shared action runs SHALL be named by its full commit hash. A test SHALL fail when one is named by a tag or a branch.

#### Scenario: A workflow names an action by its tag

- **WHEN** a release workflow names an action by a tag or a branch
- **THEN** the policy test SHALL fail and name the workflow, the job and the action
