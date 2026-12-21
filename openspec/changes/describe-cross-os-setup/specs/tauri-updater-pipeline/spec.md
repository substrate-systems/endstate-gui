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
