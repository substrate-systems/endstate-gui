## 1. Adding a save file

- [x] 1.1 Copy the file under a temporary name that the list leaves out and that ends in the file's own ending, give the copy to `profile inspect`, and rename it without replacing a file.
- [x] 1.2 Remove the copy when the engine refuses it, and show the engine's message and advice, both whole.
- [x] 1.3 Remove such copies that are older than a day when the app starts.
- [x] 1.4 Refuse a save file when the engine lacks `features.profileArchives` or did not say what it can do, before anything is written.
- [x] 1.5 Use one function for browse, drop and double-click.
- [x] 1.6 Say that the file was added right after the rename, whatever the list then shows.
- [ ] 1.7 Copy the file and ask `profile inspect` on a thread that is not the window's.

## 2. The list and the delete

- [x] 2.1 List `.endstate` and `.zip` files at once, before the engine answers about any of them.
- [ ] 2.2 Ask `profile validate` about one file at a time, on a thread that is not the window's, and keep the answer by path, size and time.
- [x] 2.3 Keep the row of a file that the engine refuses, with the message below its name.
- [x] 2.4 List an online-only file by name without opening it.
- [x] 2.5 Let the delete of a save file remove that file alone.
- [x] 2.6 Read the list again after a save.
- [x] 2.7 Show a save that is opened from the folder of the saves, and do not add it once more.

## 3. Words

- [x] 3.1 Say that Endstate added the file, and what it does not look for.
- [x] 3.2 Say on the row of a Home Manager part that setting it up runs program code that the setup names, or what Endstate does not check.

## 4. What goes

- [x] 4.1 Remove the app's own reader for save files and the archive library from both `Cargo.toml` files.
- [x] 4.2 Add a check that fails when a `Cargo.toml` or the `package.json` of the app names an archive library.
