// Clicks through the app on a Mac as a person does, and says what each page reads and what Homebrew says.
// Run with: osascript -l JavaScript scripts/mac-walk.js
const app = Application.currentApplication();
app.includeStandardAdditions = true;
const events = Application('System Events');
const root = app.doShellScript('pwd');
const sh = (line) => { try { return app.doShellScript(`export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH; cd "${root}"; ${line}`); } catch (e) { return `failed: ${e}`; } };
const ours = () => events.processes.whose({ name: { _contains: 'ndstate' } })[0];
const get = (part, name) => { try { const v = part[name](); return v === null || v === undefined ? '' : String(v); } catch (e) { return ''; } };
let wrong = 0;
const check = (what, is, more) => { if (!is) wrong += 1; console.log(`${is ? 'ok' : 'WRONG'}: ${what}${is || !more ? '' : ` (${more})`}`); };
function parts() {
  try {
    return ours().windows[0].entireContents().map((part) => ({ part, role: get(part, 'role'), says: [get(part, 'title'), get(part, 'description'), get(part, 'value')].filter(Boolean).join(' | ') }));
  } catch (e) { return []; }
}
const textOf = (found) => found.map(({ says }) => says).filter(Boolean).join('\n');
let number = 0;
function look(name) {
  number += 1;
  app.doShellScript(`cd "${root}" && screencapture -x shots/${String(number).padStart(2, '0')}-${name}.png`);
  const found = parts();
  const lines = found.filter((p) => /Text|Button|Heading|Field|Check|Switch/.test(p.role) && p.says).map((p) => `   ${p.role}: ${p.says}`);
  console.log(`=== ${number} ${name} (${found.length} parts)\n${[...new Set(lines)].slice(0, 70).join('\n')}`);
  return textOf(found);
}
function waitFor(what, words, seconds) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const text = textOf(parts());
    if (words.test(text)) { check(what, true); return text; }
    if (Date.now() > end) { check(what, false, `not there after ${seconds} s`); return null; }
    delay(2);
  }
}
function press(words) {
  const hit = parts().find((p) => /Button|Link|MenuItem/.test(p.role) && words.test(p.says));
  if (!hit) { check(`a button ${words}`, false); return false; }
  ours().frontmost = true;
  try { hit.part.actions.byName('AXPress').perform(); } catch (e) { try { hit.part.click(); } catch (again) { check(`a press on ${words}`, false, String(again)); return false; } }
  console.log(`pressed: ${hit.says}`);
  delay(1.5);
  return true;
}
const has = (name) => !/failed/.test(sh(`brew list --versions ${name}`));
const quit = () => { sh('osascript -e \'tell application "Endstate" to quit\''); delay(4); };
function part(name, walk) {
  console.log(`\n##### ${name} at ${new Date().toISOString()}`);
  try { walk(); } catch (e) { check(name, false, String(e)); look('stopped'); }
}
function run() {
  part('save this computer', () => {
    sh('open /Applications/Endstate.app');
    waitFor('the start page', /Set up this computer/, 60);
    look('start');
    press(/^Save this computer/);
    delay(5); look('save-looks');
    waitFor('the apps to save', /^Save$/m, 900);
    look('save-before');
    press(/^Save$/);
    waitFor('the receipt', /^Saved/m, 900);
    look('save-receipt');
    console.log(sh('find ~/Documents ~/Library/Application\\ Support -maxdepth 6 -name "*.endstate" | head'));
    quit();
  });
  part('a double-click on a save, with the app closed', () => {
    console.log(sh('open shots/small.endstate; echo opened'));
    const text = waitFor('the page with the saves and the opened one', /small/, 60);
    look('opened-cold');
    if (!text) { sh('open /Applications/Endstate.app'); delay(8); }
  });
  part('a double-click on a save, with the app open', () => {
    console.log(sh('cp shots/small.endstate shots/second.endstate; open shots/second.endstate; echo opened'));
    waitFor('the second save', /second/, 60);
    look('opened-warm');
  });
  part('set up', () => {
    press(/small/);
    waitFor('the plan', /^Install \d/m, 300);
    look('plan');
    press(/^Install \d/);
    delay(4); look('runs');
    waitFor('the result', /^(Done|Try again)$/m, 900);
    delay(3); look('result');
    console.log(sh('brew list --versions tree cowsay; brew list --cask --versions'));
    check('Homebrew has the two commands of the save', has('tree') && has('cowsay'));
    press(/^Done$/);
  });
  part('undo from the history', () => {
    press(/^History$/);
    waitFor('the history', /What changed/, 60);
    look('history');
    press(/^Undo/);
    delay(8); look('undo-question');
    press(/^Undo (\d|this setup)/);
    waitFor('the answer', /back to how|Partly undone|Nothing was|ran into/i, 600);
    look('undo-answer');
    check('Homebrew has them no more', !has('tree') && !has('cowsay'), sh('brew list --versions'));
  });
  console.log(`\n==> The Mac walk: ${wrong} wrong`);
}
