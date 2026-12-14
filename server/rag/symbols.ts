import ts from "typescript";

export interface SymbolSpan {
  name: string;
  start: number;
  end: number;
}

// Parse in memory only. No project config, dependency resolution or code loading.
export function definitions(path: string, text: string): SymbolSpan[] {
  if (!/\.[cm]?[jt]sx?$/i.test(path) || text.length > 200000) return [];
  try {
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
    const line = (pos: number) =>
      file.getLineAndCharacterOfPosition(pos).line + 1;
    const spans: SymbolSpan[] = [];
    const add = (name: string, node: ts.Node) => {
      spans.push({
        name,
        start: line(node.getStart(file)),
        end: line(node.getEnd()),
      });
    };
    for (const node of file.statements) {
      if (ts.isVariableStatement(node)) {
        for (const declaration of node.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name))
            add(declaration.name.text, declaration);
        }
      } else if (ts.isClassDeclaration(node) && node.name) {
        add(node.name.text, node);
        for (const member of node.members) {
          if (ts.isMethodDeclaration(member) && ts.isIdentifier(member.name)) {
            add(node.name.text + "." + member.name.text, member);
          }
        }
      } else if (
        (ts.isFunctionDeclaration(node) ||
          ts.isTypeAliasDeclaration(node) ||
          ts.isInterfaceDeclaration(node) ||
          ts.isEnumDeclaration(node)) &&
        node.name
      ) {
        add(node.name.text, node);
      }
    }
    return spans;
  } catch {
    // A truncated or unusually nested file can still be searched by line.
    return [];
  }
}
