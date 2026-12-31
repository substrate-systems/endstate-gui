## 1. Shared parts

- [x] 1.1 Keep the apps of the last look with their icons, and the programs that the look under way named (`src/lib/known-apps.ts`).
- [x] 1.2 Work out what the board shows while the engine looks (`src/lib/apps-so-far.ts`).
- [x] 1.3 Give each icon a place, and move it there (`src/components/app/board/places.ts`). Let an icon take the place of letters slowly (`src/components/app/board/face.tsx`).

## 2. Save

- [x] 2.1 Use one board for the look, its answer and the packing.
- [x] 2.2 Show the file with small pictures of its apps, in the packing and on the receipt.

## 3. Set up

- [x] 3.1 Read what each save holds, one file after the other (`src/lib/save-contents.ts`), and show it on the first page.
- [x] 3.2 Use one board for the look, its answer and the run (`src/components/app/setup/setup-work.tsx`).
- [x] 3.3 Put what a file is behind the button "About" beside each save, and take the page "What's inside" away.
- [x] 3.4 Let a file drop anywhere in the window.
- [x] 3.5 Put parts of the system after the apps (`src/lib/app-part.ts`).
- [x] 3.6 Open a save with one look when the engine says everything in it.

## 4. Manage

- [x] 4.1 Use the board of the save for the look, its answer, the choice of apps and the run (`src/components/app/manage/`).
- [x] 4.2 Show the updates of each package manager when it answers (`src/lib/manage-answer.ts`), and keep the order (`src/lib/kept-order.ts`).
- [x] 4.3 Start no step of a look that nobody waits for (`src/lib/use-manage-look.ts`).
