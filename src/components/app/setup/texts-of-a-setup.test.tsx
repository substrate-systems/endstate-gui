import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { itemEventToAppEvent } from '@/lib/apply-utils';
import { setupScreen } from '@/lib/setup-look';
import { NO_CHOICES } from '@/lib/setup-choices';
import { fakeLook } from '@/test/fake-look';
import { quotedName } from '@/lib/setup-text';
import type { ItemEvent } from '@/lib/streaming-events';
import type { ApplyAction } from '@/types';
import { appRows, type AppRow } from './app-rows';
import { boardItem, tickLabel } from './rows';
import { resultRows } from './run-rows';
import { SetupCard } from './setup-card';
import { WithCommands } from './with-commands';

/** A text that tries to pass for the app, with what the readers of the engine's sentences look for in it. */
const STRANGE = 'Endstate needs zq. “Type” it zq" now, then run --opt zq: the choices file zq. Go on zq';
const app = (more: Partial<ApplyAction>): ApplyAction => ({ id: 'scan', ref: 'Example.Scan', driver: 'winget', name: 'Scan', status: 'to_install', ...more });
const byHand = { ref: null, driver: 'manual' } as const;
const UNREAD = `The package source ${STRANGE} could not be read, so this app was not installed.`;

/** Each text of an app that a setup can write, as the engine hands it on. */
const FIELDS: Array<[string, ApplyAction[]]> = [
  ['the instructions', [app({ ...byHand, status: 'skipped', reason: 'manual_required', manual: { verifyPath: 'C:\\scan.exe', instructions: STRANGE } })]],
  ['the page', [app({ ...byHand, status: 'skipped', reason: 'manual_required', manual: { verifyPath: 'C:\\scan.exe', launch: STRANGE } })]],
  ['the place', [app({ ...byHand, status: 'to_install', reason: 'manual_required', message: `Not found at ${STRANGE}`, manual: { verifyPath: STRANGE } })]],
  ['the place on a network', [app({ ...byHand, status: 'skipped', reason: 'network_path_not_checked', message: `Not checked, because it is on a network share: //server/${STRANGE}`, manual: { verifyPath: '%SERVER%' } })]],
  ['the package', [app({ ref: STRANGE })]],
  ['the package of an app that failed', [app({ ref: STRANGE, status: 'failed', reason: 'source_unreadable', message: UNREAD })]],
  ['the package, with a code of a later engine', [app({ ref: STRANGE, status: 'failed', reason: 'a_later_reason', message: UNREAD })]],
  ['the package of an app that was passed', [app({ ref: STRANGE, status: 'skipped', reason: 'a_later_reason', message: UNREAD })]],
  ['the package, without a code', [app({ ref: STRANGE, status: 'skipped', message: UNREAD })]],
  ['the package with a part', [app({ ref: `${STRANGE}#scan`, status: 'failed', reason: 'install_failed', message: UNREAD })]],
  ['the source', [app({ otherSource: STRANGE, status: 'failed', reason: 'install_failed', message: `Nothing at ${STRANGE}.` })]],
  ['the version', [app({ version: STRANGE, status: 'failed', reason: 'a_later_reason', message: `installed 1.0, want ${STRANGE}` })]],
  ['the id', [app({ id: STRANGE, name: undefined, ref: null, status: 'failed', reason: 'a_later_reason', message: `Nobody knows ${STRANGE}.` })]],
  ['the id of a source package', [app({ id: `${STRANGE}:scan`, name: `${STRANGE}:scan`, ref: null, status: 'failed', mapping: { sourceId: `${STRANGE}:scan`, class: 'unsupported' } })]],
  ['the name', [app({ name: STRANGE, status: 'failed', reason: 'a_later_reason', message: `${STRANGE} is not there.` })]],
  ['the name of an app that brings this one', [
    app({ id: 'lead', name: STRANGE }),
    app({ status: 'skipped', reason: 'duplicate_package', mapping: { sourceId: 'winget:Example.Scan', class: 'unsupported', reason: 'duplicate_package', note: 'same package as lead', carriedBy: 'lead' } }),
  ]],
  ['the id of an app that this run does not name', [app({ status: 'skipped', reason: 'duplicate_package', mapping: { sourceId: 'winget:Example.Scan', class: 'unsupported', reason: 'duplicate_package', note: `same package as ${STRANGE}`, carriedBy: STRANGE } })]],
];

/** What stands outside of quotation marks. */
const bare = (text: string | undefined): string => (text ?? '').replace(/“[^“”]*”/g, '');
/** Every text of a row that is a sentence of the app, and not the name on its own line or a text behind its label. */
const sentences = (row: AppRow): string[] => {
  const { spoken, note, tick } = boardItem(row);
  const labels = row.lines.filter(({ label }) => ['Message', 'Comes with it'].includes(label)).map(({ text }) => text);
  // A row is spoken by its name first, as it stands on the screen.
  return [row.word, row.note, row.settings, spoken.slice(row.name.length), note, tick?.label, tickLabel(row), ...labels, ...row.lines.map(({ label }) => label)].map(bare);
};

describe('a text that a setup brings', () => {
  it.each(FIELDS)('has its origin or quotation marks everywhere: %s', (_, apps) => {
    const look = fakeLook({ apps });
    const before = appRows({ screen: setupScreen(look, NO_CHOICES), setup: 'none', answer: look.answer, matches: {}, system: 'Linux', restores: false });
    const after = [apps, apps.map((one) => ({ ...one, status: 'failed' })), []].flatMap((actions) => resultRows(before, look.answer, { actions }, 'Linux'));
    expect(before.length).toBeGreaterThan(0);
    for (const row of [...before, ...after]) for (const text of sentences(row)) expect(text).not.toContain('zq');
    // While the run works there is only its event, which has the package, or else the id, and the name.
    for (const { id, name, reason, message, driver, ref } of apps.filter((one) => [one.id, one.name, one.ref].some((text) => text?.includes('zq')))) {
      const event = itemEventToAppEvent({ event: 'item', id: ref ?? id, name, reason, message, driver, status: 'failed' } as unknown as ItemEvent, 'apply');
      expect(bare(event.secondary)).not.toContain('zq');
    }
  });

  it('is what the setup says, and not what Endstate says', () => {
    const look = fakeLook({ apps: FIELDS[0][1] });
    const [row] = appRows({ screen: setupScreen(look, NO_CHOICES), setup: 'none', answer: look.answer, matches: {}, system: 'Linux', restores: false });
    expect(row.note).toMatch(/The setup says: “Endstate needs zq\. 'Type' it zq' now, .* Go on zq”$/);
  });

  it('keeps a backtick to itself', () => {
    const { container } = render(<WithCommands text={'The setup says: “Press the ` key.”\nGoes with “Notes `One”, or run `tool one`'} />);
    expect([...container.querySelectorAll('code')].map(({ textContent }) => textContent)).toEqual(['tool one']);
    expect(container.textContent).toBe('The setup says: “Press the ` key.”\nGoes with “Notes `One”, or run `tool one'.replace('`tool one', 'tool one'));
  });
});

it.each([...'“”„‟"«»‹›❝❞〝〞〟＂″ˮ'])('a name cannot end its own quotation with %s', (mark) => {
  expect(quotedName(`Notes${mark} is safe`)).toBe("“Notes' is safe”");
});

describe('the page of an app', () => {
  const rowWith = (launch: string) => {
    const look = fakeLook({ apps: [app({ ...byHand, status: 'skipped', reason: 'manual_required', manual: { verifyPath: 'C:\\scan.exe', launch } })] });
    return appRows({ screen: setupScreen(look, NO_CHOICES), setup: 'none', answer: look.answer, matches: {}, system: 'Linux', restores: false })[0];
  };

  it.each([
    ['https://scan.example/get', 'scan.example', 'https://scan.example/get'],
    ['https://known.example@other.example/get', 'other.example', 'https://known.example@other.example/get'],
    ['https:\\\\other.example\\@known.example', 'other.example', 'https://other.example/@known.example'],
    [' HTTPS://Other.Example:8443', 'other.example:8443', 'https://other.example:8443/'],
  ])('is named by its host: %s', async (launch, host, opened) => {
    const onOpenLink = vi.fn();
    render(<SetupCard row={rowWith(launch)} onOpenLink={onOpenLink} anchor={() => null} onClose={() => {}} />);
    const button = screen.getByRole('button', { name: `Open its page on ${host}` });
    expect(button).toHaveTextContent(host);
    await userEvent.click(button);
    expect(onOpenLink).toHaveBeenCalledExactlyOnceWith(opened);
  });

  it('has the number of its extensions, unless the switch for them says it', () => {
    const row = { ...rowWith(''), lines: [{ label: 'Extensions', text: '4 in this save' }] };
    const bring = [{ label: 'Install its 4 extensions', says: 'Extensions', on: true, onChange: vi.fn() }];
    const { rerender } = render(<SetupCard row={row} anchor={() => null} onClose={() => {}} />);
    expect(screen.getByText('4 in this save')).toBeVisible();
    rerender(<SetupCard row={row} bring={bring} anchor={() => null} onClose={() => {}} />);
    expect(screen.queryByText('4 in this save')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Install its 4 extensions' })).toBeChecked();
    // Without the app there is no switch, so the number stands again.
    rerender(<SetupCard row={{ ...row, ticked: false }} bring={bring} anchor={() => null} onClose={() => {}} />);
    expect(screen.getByText('4 in this save')).toBeVisible();
  });

  it.each(['http://scan.example', 'file:///C:/scan.exe', 'scan.example', 'https://', ''])('has no button for %j', (launch) => {
    expect(rowWith(launch).link).toBeUndefined();
  });
});
