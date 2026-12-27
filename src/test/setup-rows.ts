import type { SetupChoice, SetupRow } from '@/components/app/setup/rows';

/** Invented apps, one in each state that a setup can show before a run. */
const choice = (more: Partial<SetupChoice> = {}): SetupChoice => ({
  title: 'It doesn’t run on Linux', chosen: null,
  options: [
    { id: 'colour-desk', name: 'Colour Desk', what: 'Image editor', lose: 'Your saved brushes stay behind.' },
    { id: 'light-room', name: 'Light Table', what: 'Photo editor', need: 'A graphics card.' },
  ],
  ...more,
});

export const setupRow = (key: string, name: string, more: Partial<SetupRow> = {}): SetupRow => ({ key, name, group: 'ready', lines: [], ticked: true, ...more });

export const SETUP_ROWS: SetupRow[] = [
  setupRow('notes', 'Note Stack', { lines: [{ label: 'Package', text: 'Example.NoteStack.Desktop' }, { label: 'Version', text: '4.2' }], settings: 'Can come along' }),
  setupRow('sound', 'Sound Desk'),
  setupRow('tiles', 'Tile Maker', { group: 'look', ticked: false, lines: [{ label: 'Source', text: 'https://packages.example/tiles', notable: true }] }),
  setupRow('paint', 'Paint Box', { group: 'replace', ticked: undefined, choice: choice() }),
  setupRow('zip', 'Zip Case', {
    group: 'replace', ticked: undefined,
    choice: choice({ title: 'Only part of it runs on Linux', options: [{ id: 'zip-cli', name: 'Zip Case command line', part: true, same: true, lose: 'The app window.' }] }),
  }),
  setupRow('chat', 'Chat Room', { group: 'licence', ticked: undefined, choice: choice({ title: 'Not open source', options: [{ id: 'chat', name: 'Chat Room', licence: true, same: true }] }) }),
  setupRow('scan', 'Scan Tool', { group: 'self', ticked: undefined, note: 'Download it from the maker’s site.' }),
  setupRow('task', 'Task Bar Helper', { group: 'behind', ticked: undefined, note: 'Linux doesn’t need it.' }),
];
