import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders, screen } from '../../../../test/test-utils';
import { ConfigModuleSelector } from './config-module-selector';
import type { SettingsRow } from '@/lib/setup-settings';

const row = (id: string, displayName: string, entries: number, more: Partial<SettingsRow> = {}): SettingsRow =>
  ({ id, displayName, entries, captures: [], preferences: [], works: true, ticked: true, ...more });

describe('ConfigModuleSelector', () => {
  const rows = [row('vscode', 'VS Code', 3), row('git', 'Git', 1), row('terminal', 'Windows Terminal', 2)];
  const unticked = rows.map((item) => ({ ...item, ticked: false }));
  const defaultProps = { rows, onChange: vi.fn() };

  it('renders when modules are present', () => {
    renderWithProviders(<ConfigModuleSelector {...defaultProps} />);

    expect(screen.getByTestId('config-module-selector')).toBeInTheDocument();
    expect(screen.getByText('Settings to restore:')).toBeInTheDocument();
  });

  it('is not there without settings', () => {
    const { container } = renderWithProviders(
      <ConfigModuleSelector {...defaultProps} rows={[]} />
    );

    expect(container.innerHTML).toBe('');
  });

  it('renders a checkbox for each module', () => {
    renderWithProviders(<ConfigModuleSelector {...defaultProps} />);

    expect(screen.getByText('VS Code')).toBeInTheDocument();
    expect(screen.getByText('Git')).toBeInTheDocument();
    expect(screen.getByText('Windows Terminal')).toBeInTheDocument();
  });

  it('shows file count per module when entries > 0', () => {
    renderWithProviders(<ConfigModuleSelector {...defaultProps} />);

    expect(screen.getByText('3 files')).toBeInTheDocument();
    expect(screen.getByText('1 file')).toBeInTheDocument();
    expect(screen.getByText('2 files')).toBeInTheDocument();
  });

  it('hides file count when entries is 0', () => {
    renderWithProviders(<ConfigModuleSelector {...defaultProps} rows={[row('vscode', 'VS Code', 0)]} />);

    expect(screen.getByText('VS Code')).toBeInTheDocument();
    expect(screen.queryByText('0 files')).not.toBeInTheDocument();
  });

  it('renders select all button and selects all modules', () => {
    const onChange = vi.fn();
    renderWithProviders(
      <ConfigModuleSelector {...defaultProps} rows={unticked} onChange={onChange} />
    );

    const toggleAll = screen.getByTestId('config-module-toggle-all');
    expect(toggleAll).toHaveTextContent('Tick all');
    toggleAll.click();

    expect(onChange).toHaveBeenCalledWith(['vscode', 'git', 'terminal']);
  });

  it('names its Tick all after its own group, so two selectors stay apart for a screen reader', () => {
    renderWithProviders(
      <ConfigModuleSelector {...defaultProps} rows={unticked} title="Windows settings to restore:" />
    );

    expect(screen.getByRole('button', { name: 'Tick all Windows settings to restore:' })).toBeInTheDocument();
  });

  it('renders deselect all button when all selected and deselects all', () => {
    const onChange = vi.fn();
    renderWithProviders(
      <ConfigModuleSelector {...defaultProps} onChange={onChange} />
    );

    const toggleAll = screen.getByTestId('config-module-toggle-all');
    expect(toggleAll).toHaveTextContent('Leave all out');
    toggleAll.click();

    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('takes a row away when its box is unticked', () => {
    const onChange = vi.fn();
    renderWithProviders(
      <ConfigModuleSelector {...defaultProps} onChange={onChange} />
    );

    // Click the Git checkbox to deselect it
    const gitCheckbox = screen.getByRole('checkbox', { name: /git/i });
    gitCheckbox.click();

    expect(onChange).toHaveBeenCalledWith(['vscode', 'terminal']);
  });

  it('adds a row when its box is ticked', () => {
    const onChange = vi.fn();
    renderWithProviders(
      <ConfigModuleSelector
        {...defaultProps}
        rows={[rows[0], unticked[1], unticked[2]]}
        onChange={onChange}
      />
    );

    // Click the Git checkbox to select it
    const gitCheckbox = screen.getByRole('checkbox', { name: /git/i });
    gitCheckbox.click();

    expect(onChange).toHaveBeenCalledWith(['vscode', 'git']);
  });

  it('has no box for settings that cannot come back, and says why in their row', () => {
    const onChange = vi.fn();
    const why = 'The setup saved nothing for this version.';
    renderWithProviders(<ConfigModuleSelector {...defaultProps} rows={[unticked[0], row('git', 'Git', 1, { works: false, why, ticked: false })]} onChange={onChange} />);

    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByText('Git')).toHaveTextContent(why);
    // "Tick all" is about the boxes that are there.
    screen.getByTestId('config-module-toggle-all').click();
    expect(onChange).toHaveBeenCalledWith(['vscode']);
  });

  it('has no Tick all when no row has a box', () => {
    renderWithProviders(<ConfigModuleSelector {...defaultProps} rows={[row('git', 'Git', 1, { why: 'Its app is not ticked.', ticked: false })]} />);

    expect(screen.queryByTestId('config-module-toggle-all')).not.toBeInTheDocument();
  });

  it('says on a ticked row what keeps it out of the run', () => {
    renderWithProviders(<ConfigModuleSelector {...defaultProps} rows={[{ ...rows[1], note: 'Not in this run' }]} />);

    expect(screen.getByRole('checkbox', { name: /Git\s*Not in this run/ })).toBeChecked();
  });
});
