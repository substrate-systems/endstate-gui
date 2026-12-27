## Why

Someone who sets up a new computer needs to see which apps changed and what they must copy themselves, and must learn the second before the old computer is erased. Someone who saves a computer needs to see what Endstate could not read. Undo can leave an app when Endstate cannot tell whether the setup installed it, and must say so.

## What Changes

- Show replacement names and known losses on the setup preview and result.
- Name unread sources and apps on the Save receipt and give the reason for missing settings. Settings that Endstate leaves out by rule are listed and do not change the title.
- Say on the Save receipt, and again after every real setup of more than one app, that documents, photos, mail, browser bookmarks, browser passwords and app licences are not in a save.
- Name the settings switch in the result when it stayed off.
- Name the apps that Undo leaves because Endstate cannot tell who installed them, and close a successful rollback that left them. The engine sends this answer from the release after 2.40.0; older engines keep the present texts.

## Capabilities

### Modified Capabilities

These capabilities come from changes that are still open: `set-up-apps-on-one-screen`, `save-apps-on-one-screen` and `describe-cross-os-setup`. They are archived before this change.

- `setup-screen`: app differences and what an app setup leaves behind.
- `save-screen`: reasons and names for incomplete capture on the receipt.
- `cross-os-desktop-setup`: Undo results for apps of unknown origin.

## Impact

The app changes, and no engine command is added. Not part of this change: a warning on the new computer about apps and settings that the old one could not read. The save holds their names already, but the engine does not return them to the setup preview, and it records no failed source. That needs an engine change first.
