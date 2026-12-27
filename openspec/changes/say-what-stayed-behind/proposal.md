## Why

Someone setting up a new computer needs to see which apps changed, what the save could not read and what needs a separate move. Undo can also keep an app on purpose.

## What Changes

- Show replacement names and known losses on the setup preview and result.
- Summarise unread sources, apps and settings on the Save receipt using the capture answer.
- Name personal data that an app setup does not move and point to the settings switch when it stayed off.
- Show intentionally kept apps in the Undo result and close successful rollbacks that kept them.

## Capabilities

### Modified Capabilities

- `setup-screen`: app differences and what an app setup leaves behind.
- `save-screen`: a summary of incomplete capture on the receipt.
- `cross-os-desktop-setup`: Undo results for intentionally kept apps.

## Impact

The setup preview lacks the saved capture record. A warning on the destination needs the engine to return the recorded completeness, including sources that failed rather than sources it did not ask.
