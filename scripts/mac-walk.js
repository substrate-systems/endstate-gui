// Clicks through the app on a Mac as a person does and says what each page reads. Run with: osascript -l JavaScript
const app = Application.currentApplication();
app.includeStandardAdditions = true;
const events = Application('System Events');
const ours = () => events.processes.whose({ name: { _contains: 'ndstate' } })[0];
const get = (part, name) => {
  try { const v = part[name](); return v === null || v === undefined ? '' : String(v); } catch (e) { return ''; }
};
let shown = [];
function parts() {
  const all = ours().windows[0].entireContents();
  return all.map((part) => ({ part, role: get(part, 'role'), says: [get(part, 'title'), get(part, 'description'), get(part, 'value')].filter(Boolean).join(' | ') }));
}
function look(name, wait) {
  delay(wait);
  app.doShellScript(`cd "${root}" && screencapture -x shots/${name}.png`);
  let found = [];
  try { found = parts(); } catch (e) { console.log(`cannot read the page: ${e}`); }
  shown = found;
  const lines = found.filter((p) => /Text|Button|Heading|Field|Check|Switch/.test(p.role) && p.says).map((p) => `${p.role}: ${p.says}`);
  console.log(`=== ${name} (${found.length} parts)\n${lines.slice(0, 60).join('\n')}`);
}
function press(label, exact) {
  ours().frontmost = true;
  const hit = parts().find((p) => p.role === 'AXButton' && (exact ? p.says.split(' | ').includes(label) : p.says.includes(label)));
  if (!hit) { console.log(`NOT FOUND: ${label}`); return false; }
  try { hit.part.actions.byName('AXPress').perform(); } catch (e) { hit.part.click(); }
  console.log(`pressed: ${label}`);
  return true;
}
const root = app.doShellScript('pwd');
function run() {
  look('1-start', 1);
  press('Set up this computer'); delay(4);
  press('Open another file'); delay(3);
  ours().frontmost = true;
  events.keystroke('g', { using: ['command down', 'shift down'] }); delay(2);
  events.keystroke(`${root}/shots/small.endstate`); delay(1);
  events.keyCode(36); delay(2);
  look('2-file-dialog', 1);
  events.keyCode(36); delay(4);
  press('Just opened');
  look('3-plan', 40);
  press('Install'); look('4-running', 4); look('5-result', 90);
  press('Undo'); look('6-undo', 15);
  press('Undo'); press('Remove'); look('7-undone', 60);
}
