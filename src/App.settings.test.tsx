/** The settings and the pages behind them: who gets there, and where Back leads. */
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { holdPage } from './lib/page-hold';
import { capabilitiesOf } from './test/fake-setup-engine';
import { installSetup, removeSetup } from './test/setup-app';
import { cleanup, renderWithProviders, screen, waitFor, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./streaming-runner', async () => ({
  ...await vi.importActual<object>('./streaming-runner'), runEndstateStreaming: (await import('./test/setup-app')).stream,
}));
// The choice of the folder asks the shell, and there is no shell here.
vi.mock('./components/app/settings/storage-location', () => ({ StorageLocation: () => null }));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

const session = { signedIn: true, slow: 0 };
beforeEach(() => {
  vi.stubGlobal('__APP_VERSION__', '1.0.0');
  session.signedIn = true;
  const capabilities = capabilitiesOf();
  installSetup({ apps: [] }, {
    capabilities: { ...capabilities, features: { ...capabilities.features, hostedBackup: { supported: true, providerKind: 'endstate-cloud' } }, commands: { ...capabilities.commands, backup: { supported: true, flags: ['--if-changed'] } } } as never,
    alter: (command, args, data) => {
      if (command !== 'backup') return data;
      if (args[0] === 'logout') { session.signedIn = false; return {}; }
      if (args[0] === 'login') { session.signedIn = true; return { userId: 'person', email: 'person@example.com', subscriptionStatus: 'active' }; }
      if (args[0] === 'status' && session.slow) return new Promise((done) => { setTimeout(() => done({ signedIn: false }), session.slow); });
      if (args[0] === 'status') return session.signedIn ? { signedIn: true, userId: 'person', email: 'person@example.com', issuerUrl: 'https://backup.example', subscriptionStatus: 'active' } : { signedIn: false, issuerUrl: 'https://backup.example' };
      return args[0] === 'list' ? { backups: [] } : args[0] === 'versions' ? { versions: [] } : data;
    },
  });
});
afterEach(() => { cleanup(); removeSetup(); vi.unstubAllGlobals(); });

const title = (name: string) => screen.findByRole('heading', { name, level: 1 });
const press = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => user.click(await screen.findByRole('button', { name }));

it('settings: leads back step by step to the page that the person came from', async () => {
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByTestId('intent-setup'));
  await screen.findByRole('heading', { name: 'Set up from what?' });
  await press(user, 'Settings');
  await title('Settings');
  await press(user, 'See your saves');
  await title('Endstate Cloud');
  // The gear is there too. It is the same page as one step back, so the way does not get longer.
  await press(user, 'Settings');
  await title('Settings');
  await press(user, 'Back');
  expect(await screen.findByRole('heading', { name: 'Set up from what?' })).toBeVisible();
});

it('sign-in: comes after signing out, leads to the saves, and Back does not return to the form', async () => {
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await press(user, 'Settings');
  // The engine needs a moment for its next status. The message stays all the same.
  session.slow = 800;
  await press(user, 'Sign out');
  await title('Sign in to Endstate Cloud');
  await new Promise((done) => { setTimeout(done, 1_000); });
  session.slow = 0;
  expect(screen.getByText('Signed out.')).toBeVisible();
  expect(session.signedIn).toBe(false);
  await user.type(screen.getByLabelText('Email'), 'person@example.com');
  await user.type(screen.getByLabelText('Password'), 'an invented password{Enter}');
  await title('Endstate Cloud');
  await press(user, 'Back');
  await title('Settings');
  expect(await screen.findByText('Signed in as person@example.com')).toBeVisible();
  await press(user, 'Back');
  await waitFor(() => expect(screen.getByTestId('intent-setup')).toBeVisible());
});

it('sign-in: stands in the place of the saves online for a person who is not signed in', async () => {
  session.signedIn = false;
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await press(user, 'Settings');
  expect(await within(screen.getByTestId('settings-page')).findByText('You are not signed in')).toBeVisible();
  await press(user, 'Use it');
  expect(await title('Finish your account')).toBeVisible();
  await press(user, 'Back');
  await title('Settings');
  await press(user, 'Sign in');
  expect(await title('Sign in to Endstate Cloud')).toBeVisible();
  // Another way to the saves online, which does not go through the settings.
  await press(user, 'Back');
  await title('Settings');
  await user.keyboard('{Control>}k{/Control}');
  await user.click(await screen.findByText('Go to Backup'));
  expect(await title('Sign in to Endstate Cloud')).toBeVisible();
  expect(screen.getByLabelText('Email')).toBeVisible();
});

it('stays on a page that holds a recovery key which nobody has kept yet', async () => {
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await screen.findByTestId('intent-setup');
  const letGo = holdPage();
  await user.keyboard('{Control>},{/Control}');
  await user.keyboard('{Control>}k{/Control}');
  await user.click(await screen.findByText('Go to Backup'));
  expect(screen.queryByText('Sign in to Endstate Cloud')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Settings' })).toBeNull();
  letGo();
  await user.keyboard('{Control>},{/Control}');
  await title('Settings');
});
