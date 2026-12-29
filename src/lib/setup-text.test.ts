import { describe, expect, it } from 'vitest';
import { adviceBeforeCommand, adviceText, asLine, labelled, oneLine, plainName, quotedId, quotedName, shortName, withoutCommands, briefNames } from './setup-text';

describe('oneLine', () => {
  it('puts a text on one line without control or direction characters', () => {
    expect(oneLine(' Photo\n\n\teditor\u2028pro\u0007 ')).toBe('Photo editor pro');
    expect(oneLine('\u202EPhoto\u2066 \u200Beditor\u200F\u061C\uFEFF')).toBe('Photo editor');
  });

  it('keeps the joiners that a name needs in its own script', () => {
    expect(oneLine('\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645')).toBe('\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645');
    expect(oneLine('Crew \u{1F469}\u200D\u{1F680}')).toBe('Crew \u{1F469}\u200D\u{1F680}');
  });
});

describe('a character that shows nothing', () => {
  it('is taken out', () => {
    // Fillers, an invisible joiner, a variation selector, a blank Braille cell and a tag.
    for (const blank of ['\u3164', '\uFFA0', '\u115F', '\u034F', '\uFE0F', '\u2800', '\u180E', '\u{E0041}']) {
      expect(oneLine(`Photo${blank} editor${blank}`), blank.codePointAt(0)!.toString(16)).toBe('Photo editor');
      expect(plainName(blank, 'photo-editor')).toBe('photo-editor');
    }
  });

  it('leaves a letter only the marks that a script needs', () => {
    const stacked = `P${'\u0301'.repeat(40)}hoto`;
    expect([...oneLine(stacked)]).toHaveLength('Photo'.length + 4);
    expect([...oneLine(`P${'\u0301\u200D'.repeat(40)}hoto`)].filter((c) => c === '\u0301')).toHaveLength(4);
    // Vietnamese with separate marks, Thai and Hindi stay as they are.
    for (const word of ['Vie\u0323\u0302t', '\u0E19\u0E49\u0E33', '\u0915\u094D\u0937\u093F']) expect(oneLine(word)).toBe(word);
  });
});

describe('a text that the engine did not send', () => {
  it('is empty and does not stop the screen', () => {
    expect(oneLine(undefined)).toBe('');
    expect(oneLine(null)).toBe('');
  });
});

describe('plainName', () => {
  it('keeps an ordinary name as it is', () => {
    expect(plainName('Notepad++ (64-bit x64)')).toBe('Notepad++ (64-bit x64)');
  });

  it('keeps a long name in full, because the screen wraps it', () => {
    for (const name of ['a'.repeat(300), '\u{1F680}'.repeat(200)]) expect(plainName(name)).toBe(name);
  });

  it('takes the first text that shows something', () => {
    expect(plainName(undefined, '\u200B\n', 'photo-editor')).toBe('photo-editor');
    expect(plainName(undefined, null, '')).toBe('');
  });
});

describe('shortName', () => {
  it('cuts a long name, between two characters', () => {
    expect(shortName('a'.repeat(80))).toBe('a'.repeat(80));
    expect(shortName('a'.repeat(81))).toBe(`${'a'.repeat(79)}…`);
    expect(shortName('\u{1F680}'.repeat(200))).toBe(`${'\u{1F680}'.repeat(79)}…`);
    expect(shortName(undefined, '\u200B\n', 'photo-editor')).toBe('photo-editor');
  });
});

describe('quotedName', () => {
  it('marks where a name starts and ends', () => {
    expect(quotedName('Photo\neditor')).toBe('“Photo editor”');
    expect(quotedName('Photo” editor "pro“')).toBe("“Photo' editor 'pro'”");
  });

  it('quotes nothing when there is no name', () => {
    expect(quotedName(undefined, '\u200B')).toBe('');
  });
});

describe('quotedId', () => {
  it('keeps a space at the start or the end, which the engine counts', () => {
    expect(quotedId('tools ')).toBe('“tools\u00A0”');
    expect(quotedId(' \ttools')).toBe('“\u00A0tools”');
    expect(quotedId('editor,player')).toBe('“editor,player”');
    expect(quotedId('  ')).toBe('');
    expect(quotedId(null)).toBe('');
  });
});

describe('adviceText', () => {
  it('has the advice for a person at a window, and no command for a terminal', () => {
    expect(adviceText('Close the app,\n then try again.')).toBe('Close the app, then try again.');
    expect(adviceText('Endstate keeps a copy. Look in example.endstate and in the folder.')).toBe('Endstate keeps a copy. Look in example.endstate and in the folder.');
    for (const none of [null, undefined, '', 'Run the restore with --restore-target a=b.', '--only notes', 'Start the app once. Then run endstate restore.', 'Run `endstate apply` again.']) expect(adviceText(none), String(none)).toBeUndefined();
  });
});

describe('a text of the engine that names a command', () => {
  it('ends before the sentence with the command when it is advice', () => {
    expect(adviceBeforeCommand('Look in example.nix first. Then run "endstate restore". It takes a while.')).toBe('Look in example.nix first.');
    expect(adviceBeforeCommand('Look in /home/example/my--files first.')).toBe('Look in /home/example/my--files first.');
    for (const none of [null, undefined, '', "Re-apply it with 'endstate apply --enable-restore'."]) expect(adviceBeforeCommand(none), String(none)).toBe('');
  });

  it('loses only the sentence with the command when it is a message', () => {
    expect(withoutCommands('It keeps token.json. An update without --only leaves it out. The rest is new.')).toBe('It keeps token.json. The rest is new.');
    expect(withoutCommands('A built-in app - the clock - was skipped.')).toBe('A built-in app - the clock - was skipped.');
    expect(withoutCommands('Use --only next time')).toBe('');
  });
});

describe('labelled', () => {
  it('has the whole text on one line, and says something for a text that shows nothing', () => {
    expect(labelled('Source', `example\n\u202E${'x'.repeat(300)}`)).toBe(`Source: example ${'x'.repeat(300)}`);
    expect(labelled('New value', '\u200D', 'empty')).toBe('New value: empty');
  });
});

describe('the stops of a line', () => {
  it.each([
    ['Left out', 'Left out'],
    ['Start it once.', 'Start it once'],
    ['Start it once. Then set up again', 'Start it once. Then set up again.'],
    ['Start it once. Then set up again.', 'Start it once. Then set up again.'],
    ['It leaves these alone. /home/user/.example: another app has them.', 'It leaves these alone. /home/user/.example: another app has them.'],
    ['Version 6.0. “Notes” has another one', 'Version 6.0. “Notes” has another one.'],
    ['Is it open? Close it', 'Is it open? Close it.'],
    ['Dr. Example is here', 'Dr. Example is here'],
    ['Looking for apps…', 'Looking for apps…'],
    ['Look again. Is it still open?', 'Look again. Is it still open?'],
    ['', ''],
  ])('%s', (text, line) => {
    expect(asLine(text)).toBe(line);
  });
});

describe('the name of an app in brief', () => {
  it.each([
    ['7-Zip 25.01 (x64)', '7-Zip'], ['Notepad++ (64-bit x64)', 'Notepad++'], ['Mozilla Firefox (x64 en-GB)', 'Mozilla Firefox'], ['foobar2000 v2.25.2 (x64)', 'foobar2000'],
    ['SyncTrayzor (x64) version 2.2.0.0', 'SyncTrayzor'], ['DBeaver 26.2.0 (current user)', 'DBeaver'], ['PowerShell 7.6.11.0-x64', 'PowerShell'], ['PowerToys (Preview) x64', 'PowerToys (Preview)'],
    ['Microsoft 365', 'Microsoft 365'], ['Java 8 Update 401', 'Java 8 Update 401'], ['Paint 3D', 'Paint 3D'], ['4.0', '4.0'], ['x64', 'x64'],
    ['Example Redistributable (x64) - 14.38.33135', 'Example Redistributable'],
  ])('%s is %s', (name, brief) => expect(briefNames([name])).toEqual([brief]));

  it('stays in full where two apps would then have one name', () => {
    expect(briefNames(['Python 3.12.10', 'Python 3.11.9', 'GIMP 3.2.4', 'Editor', 'Editor (User)'])).toEqual(['Python 3.12.10', 'Python 3.11.9', 'GIMP', 'Editor', 'Editor (User)']);
  });
});
