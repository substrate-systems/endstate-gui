import { describe, expect, it } from 'vitest';
import type { ApplyAction } from '@/types';
import { administratorNews, administratorStep } from './administrator-step';

type Native = NonNullable<NonNullable<ApplyAction['mapping']>['native']>;
const waiting = (native: Partial<Native> | undefined, reason = 'native_preview_required') => ({
  id: 'terminal', driver: 'catalog', status: 'skipped', reason,
  mapping: { class: 'exact', native: native && { ref: 'term', distribution: 'fedora', architecture: 'x86_64', status: 'available', ...native } },
}) as ApplyAction;

describe('the step of a program that needs the administrator password', () => {
  it.each([
    ['dnf5', 'term', 'sudo dnf install term'],
    ['apt', 'term', 'sudo apt install term'],
    ['dnf5', 'libterm-3.0_x+y', 'sudo dnf install libterm-3.0_x+y'],
  ])('is one line for %s and %s', (transport, name, command) => {
    expect(administratorStep(waiting({ transport, package: name }))).toEqual({
      command, text: `It needs the administrator password, so you install it yourself. Copy this line into a terminal. It installs the package “${name}”. After that, press “Check again”.`,
    });
  });

  it.each([
    ['the ending of a file', 'term.rpm'], ['the ending of a file for apt', 'term.DEB'], ['another command', 'term; reboot'], ['a value of the shell', 'term$HOME'], ['a second package', 'term other'], ['a second line', 'term\nreboot'],
    ['an option', '--assumeyes'], ['a place', '/tmp/term.rpm'], ['a pattern', 'term*'], ['a letter of another script', 'tеrm'], ['no name', ''],
  ])('has no line when the name of the package holds %s', (_, name) => {
    expect(administratorStep(waiting({ transport: 'dnf5', package: name }))!.command).toBeUndefined();
  });

  it('has no line that would remove a package, or that another package makes fail', () => {
    expect(administratorStep(waiting({ transport: 'apt', package: 'term-' }))!.command).toBeUndefined();
    expect(administratorStep(waiting({ transport: 'dnf5', package: 'term', replaces: ['term-free'] }))!.command).toBeUndefined();
  });

  it.each([
    ['the engine names no manager', waiting({ package: 'term' }, 'native_approval_unavailable'), 'It needs the administrator password, so you install it yourself. Its package is called “term”.'],
    ['this app does not know the manager', waiting({ transport: 'a-later-one', package: 'term' }), 'It needs the administrator password, so you install it yourself. Its package is called “term”.'],
    ['the manager could not be asked', waiting({ package: 'term' }, 'native_unknown'), 'The package manager could not check this package. It can help to look again in a few minutes. Its package is called “term”.'],
    ['the engine names no package', waiting(undefined), 'It needs the administrator password, so you install it yourself.'],
  ])('names the package and the software centre when %s', (_, action, start) => {
    expect(administratorStep(action)).toEqual({ text: `${start} Install it with the software centre of this system. After that, press “Check again”.` });
  });

  it('has one line for all of them, which names the only one', () => {
    const row = (name: string, action = waiting({ transport: 'dnf5', package: 'term' })) => ({ name, action });
    expect(administratorNews([row('Term')])).toBe('“Term” needs the administrator password. Press “Term” to see how you install it.');
    expect(administratorNews([row('Term'), row('Snap')])).toBe('2 apps need the administrator password. Press one to see how you install it.');
    expect(administratorNews([row('Term'), row('Snap')], true)).toBe('2 apps need the administrator password. You install them yourself after this setup, and Endstate shows you how.');
    expect(administratorNews([{ ...row('Term'), group: 'out' }, row('Snap')])).toBe('“Snap” needs the administrator password. Press “Snap” to see how you install it.');
    expect(administratorNews([row('Term', { ...waiting({ package: 'term' }), status: 'present' })])).toBeUndefined();
  });

  it('is not there for a package that this system does not have, or that is here', () => {
    expect(administratorStep(waiting({ transport: 'dnf5', package: 'term', status: 'missing' }, 'native_missing'))).toBeUndefined();
    expect(administratorStep({ ...waiting({ transport: 'dnf5', package: 'term' }), status: 'present' })).toBeUndefined();
  });
});
