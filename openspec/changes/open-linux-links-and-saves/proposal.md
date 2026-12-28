## Why

Clicking a sign-in link or a save should work as soon as the app is installed.
The installed app should handle the click without needing a second launcher in the user's files.

## What changes

- The package tells Linux that Endstate opens its links and `.endstate` files. General types, such as ZIP files, stay with the program that the person chose.
- A click opens the link or save in the window that is already running, if there is one.
- Only an AppImage, which has no installed entry, still makes a link handler of its own. An installed app corrects a handler that an earlier version made.
- A save on another computer, which Linux hands over as an address, gets a message that says what to do.
