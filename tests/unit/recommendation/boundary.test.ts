import {readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
import ts from "typescript";
import {it,expect} from "vitest";
it("recommendation is pure and imports only its own modules or itinerary domain",()=>{
  const root=join(process.cwd(),"src/domain/recommendation");
  for(const file of readdirSync(root).filter(f=>f.endsWith(".ts"))){
    const ast=ts.createSourceFile(file,readFileSync(join(root,file),"utf8"),ts.ScriptTarget.Latest,true);
    function visit(node:ts.Node){
      if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier))
        expect(node.moduleSpecifier.text).toMatch(/^(?:\.\/[a-z-]+|\.\.\/itinerary\/[a-z-]+)$/);
      if(ts.isCallExpression(node)){
        expect(node.expression.getText(ast)).not.toMatch(/^(?:fetch|require|Date\.now|Math\.random|performance\.now)$/);
        expect(node.expression.kind).not.toBe(ts.SyntaxKind.ImportKeyword);
      }
      if(ts.isNewExpression(node)&&node.expression.getText(ast)==="Date")expect(node.arguments?.length??0).toBeGreaterThan(0);
      if(ts.isIdentifier(node)&&["process","window","document","indexedDB","XMLHttpRequest","localStorage"].includes(node.text)){
        const parent=node.parent;
        expect((ts.isPropertyAccessExpression(parent)&&parent.name===node)||(ts.isPropertyAssignment(parent)&&parent.name===node)||(ts.isPropertySignature(parent)&&parent.name===node)||ts.isPropertyDeclaration(parent)&&parent.name===node).toBe(true);
      }
      ts.forEachChild(node,visit);
    }
    visit(ast);
  }
});
