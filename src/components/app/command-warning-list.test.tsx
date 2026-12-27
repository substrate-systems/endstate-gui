import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, within } from '../../test/test-utils';
import { CommandWarningDetails, CommandWarningList } from './command-warning-list';
import { useShowDetails } from '@/lib/use-show-details';

vi.mock('@/lib/use-show-details', () => ({
  useShowDetails: vi.fn(() => false),
}));

/** A single sentence stands without its stop, as every other line does. */
const shown = (message: string) => message.replace(/\.$/, '');

describe('CommandWarningList', () => {
  beforeEach(() => {
    vi.mocked(useShowDetails).mockReturnValue(false);
  });

  it('renders no warning region when warnings are absent or empty', () => {
    const view = renderWithProviders(<CommandWarningList />);

    expect(screen.queryByRole('region', { name: /warnings/i })).not.toBeInTheDocument();

    view.rerender(<CommandWarningList warnings={[]} />);

    expect(screen.queryByRole('region', { name: /warnings/i })).not.toBeInTheDocument();
  });

  it('preserves messages, order, duplicates, and unknown codes with advisory semantics', () => {
    const repeated = {
      code: 'two_copies_installed',
      message: 'Possible duplicate: keep both entries until you decide.',
      driver: 'choco.community',
      ref: 'git.install',
    };
    const unknownMessage = 'The staged payload of apps.example has another generation.';

    renderWithProviders(
      <CommandWarningList
        warnings={[
          repeated,
          {
            code: 'future_warning_code',
            message: unknownMessage,
            driver: 'Winget.MixedCase',
            ref: 'Vendor.Product+Preview',
          },
          repeated,
        ]}
      />,
    );

    const region = screen.getByRole('region', { name: /warnings/i });
    const list = within(region).getByRole('list');
    const items = within(list).getAllByRole('listitem');

    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText(shown(repeated.message), { exact: true })).toBeInTheDocument();
    expect(within(items[1]).getByText('The staged payload of “Example” has another generation', { exact: true })).toBeInTheDocument();
    expect(within(items[2]).getByText(shown(repeated.message), { exact: true })).toBeInTheDocument();
    expect(screen.getAllByText(shown(repeated.message), { exact: true })).toHaveLength(2);
    expect(region).not.toHaveTextContent(/future_warning_code/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('leaves the code and the sentence of the engine to the details', async () => {
    vi.mocked(useShowDetails).mockReturnValue(true);
    const message = 'The staged payload of apps.example has another generation. Run it with --only apps.example.';
    renderWithProviders(<CommandWarningList warnings={[{ code: 'future_warning_code', message }]} />);
    await userEvent.click(screen.getByRole('button', { name: /details/i }));
    expect(document.body).toHaveTextContent('Endstate: The staged payload of apps.example has another generation.');
    expect(document.body).toHaveTextContent('Code: future_warning_code');
  });

  // Driver and package-ref jargon is technical detail. The default view must
  // show only the engine's message.
  it('keeps driver and ref out of the default view', () => {
    renderWithProviders(
      <CommandWarningList
        warnings={[{ code: 'two_copies_installed', message: 'Git is listed twice.', driver: 'chocolatey', ref: 'git.install' }]}
      />,
    );

    const item = within(screen.getByRole('list')).getByRole('listitem');
    expect(item.textContent).toBe('Git is listed twice');
    expect(item).not.toHaveTextContent('Driver:');
    expect(item).not.toHaveTextContent('git.install');
  });

  it('shows the sentences of the engine behind a line of the app, and none that names a command', async () => {
    vi.mocked(useShowDetails).mockReturnValue(true);
    const warning = { code: 'excluded_settings_kept', message: 'The save keeps token.json, because another app uses it. To leave it out, add apps.example to --exclude.' };
    const view = renderWithProviders(<CommandWarningDetails warning={warning} shown="The settings of Example are in the file." />);
    await userEvent.click(screen.getByRole('button', { name: /details/i }));
    expect(document.body).toHaveTextContent('Endstate: The save keeps token.json, because another app uses it.');
    expect(document.body).not.toHaveTextContent('--exclude');
    // Details without any word of the engine would say nothing of an engine that only names a command.
    view.rerender(<CommandWarningDetails warning={{ ...warning, message: 'Add apps.example to --exclude.' }} shown="The settings of Example are in the file." />);
    expect(document.body).toHaveTextContent('Endstate: Add apps.example to --exclude.');
    expect(document.body).toHaveTextContent('Code: excluded_settings_kept');
    // The line above already says it, only without the stop.
    view.rerender(<CommandWarningDetails warning={{ ...warning, message: 'Example Clock was skipped.' }} shown="Example Clock was skipped" />);
    expect(document.body).not.toHaveTextContent('Endstate:');
  });

  it('reveals driver and ref verbatim behind Details, without inventing an absent field', async () => {
    vi.mocked(useShowDetails).mockReturnValue(true);
    renderWithProviders(
      <CommandWarningList
        warnings={[
          {
            code: 'optional_driver_unavailable',
            message: 'Chocolatey is unavailable.',
            driver: 'chocolatey',
          },
          {
            code: 'package_advisory',
            message: 'Package-specific advisory.',
            ref: 'Vendor.Package+Preview',
          },
        ]}
      />,
    );

    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items[0]).not.toHaveTextContent('Driver:');

    await userEvent.click(within(items[0]).getByRole('button', { name: 'Details' }));
    await userEvent.click(within(items[1]).getByRole('button', { name: 'Details' }));

    expect(within(items[0]).getByText('Driver: chocolatey', { exact: true })).toBeInTheDocument();
    expect(items[0]).not.toHaveTextContent('Ref:');
    expect(within(items[1]).getByText('Ref: Vendor.Package+Preview', { exact: true })).toBeInTheDocument();
    expect(items[1]).not.toHaveTextContent('Driver:');
  });
});

describe('a number of settings that the screen counts itself', () => {
  it('stands neither on the line nor in its details', async () => {
    vi.mocked(useShowDetails).mockReturnValue(true);
    renderWithProviders(<CommandWarningList warnings={[{ code: 'restore_entries_not_selected', message: 'This run does not restore 3 of the settings in the setup, because Endstate does not know them as settings of an app. They stay in the setup, and you can copy them from there yourself.' }]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Details' }));
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('Some settings of this setup do not come along, because Endstate does not know which app they belong to. They stay in the setup');
    expect(item).toHaveTextContent('Code: restore_entries_not_selected');
    expect(item).not.toHaveTextContent(/\d/);
  });
});

describe('CommandWarningList app names', () => {
  const warning = { code: 'config_not_carried', message: 'The settings files of apps.example-tool stay in the save.' };

  it('shows the name of the app that a module id belongs to in this run', () => {
    renderWithProviders(
      <CommandWarningList
        warnings={[warning]}
        actions={[{ id: 'example-tool', status: 'skipped', name: 'Example Tool', mapping: { class: 'exact', moduleId: 'apps.example-tool' } }]}
      />,
    );

    expect(screen.getByText('Some settings of “Example Tool” do not come along')).toBeInTheDocument();
  });

  it('names no app when the run names none', () => {
    renderWithProviders(<CommandWarningList warnings={[warning]} actions={[]} />);

    expect(screen.getByText('Some settings do not come along')).toBeInTheDocument();
  });
});
