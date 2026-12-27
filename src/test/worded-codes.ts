import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/**
 * The codes for which the source of the app has words of its own, with the places that have them. Nobody keeps a list of
 * the tables: a code counts wherever the source gives it a text, as
 *
 * - the name of an entry whose value holds a text, also through a name of the same file or through a function, and the first
 *   of the values of a list, as in `new Map([['code', 'Text']])`
 * - a value that a condition asks for before a text: `is === 'code' ? 'Text' : …`, `if`, `case`, `&&`, `CODES.has(is)`
 *
 * An empty text counts too: there the app shows nothing on purpose, also when the engine begins to say something.
 */
export function wordedCodes(files: Readonly<Record<string, string>>): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [name, text] of Object.entries(files)) {
    const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const named = new Map<string, ts.Expression>();
    const collect = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) named.set(node.name.text, node.initializer);
      ts.forEachChild(node, collect);
    };
    collect(file);

    /** Whether a person reads something of it. A word alone is a state, a code or a class. A name stands for its value, once. */
    const speaks = (node: ts.Node, isNamed = false): boolean => {
      if (ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) return /\p{L}[,’]? \p{Ll}/u.test(node.text);
      const value = ts.isIdentifier(node) && !isNamed ? named.get(node.text) : undefined;
      if (value) return speaks(value, true);
      return ts.forEachChild(node, (child) => speaks(child, isNamed) || undefined) ?? false;
    };
    /** The values that a condition asks for, also those of a list with a name. */
    const asked = (node: ts.Node, isNamed = false): string[] => {
      if (ts.isStringLiteral(node)) return [node.text];
      const value = ts.isIdentifier(node) && !isNamed ? named.get(node.text) : undefined;
      if (value && (ts.isNewExpression(value) || ts.isArrayLiteralExpression(value))) return asked(value, true);
      const all: string[] = [];
      ts.forEachChild(node, (child) => { all.push(...asked(child, isNamed)); });
      return all;
    };
    const put = (codes: readonly string[], node: ts.Node) => {
      const place = `${name}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`;
      for (const code of codes) found.set(code, [...new Set([...found.get(code) ?? [], place])]);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
        && (speaks(node.initializer) || (ts.isStringLiteral(node.initializer) && node.initializer.text === ''))) put([node.name.text], node);
      if (ts.isArrayLiteralExpression(node) && node.elements.length > 1 && ts.isStringLiteral(node.elements[0]) && node.elements.slice(1).some((one) => speaks(one))) put([node.elements[0].text], node);
      if (ts.isConditionalExpression(node) && speaks(node.whenTrue)) put(asked(node.condition), node);
      if (ts.isIfStatement(node) && speaks(node.thenStatement)) put(asked(node.expression), node);
      if (ts.isCaseClause(node) && node.statements.some((one) => speaks(one))) put(asked(node.expression), node);
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && speaks(node.right)) put(asked(node.left), node);
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return found;
}

/** Every source file of the app itself: no tests, and nothing that only they use. */
export function appSource(folder = 'src'): Record<string, string> {
  return Object.fromEntries(readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const place = path.join(folder, entry.name);
    if (entry.isDirectory()) return ['test', 'e2e'].includes(entry.name) ? [] : Object.entries(appSource(place));
    return /\.tsx?$/.test(entry.name) && !/\.(?:test|d)\./.test(entry.name) ? [[place, readFileSync(place, 'utf8')]] : [];
  }));
}
