import {readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
import ts from "typescript";
import {expect,it} from "vitest";
it("pure itinerary domain imports only local modules or approved pure shared contracts; no I/O or implicit seed/clock",()=>{
  const root=join(process.cwd(),"src/domain/itinerary");
  for(const file of readdirSync(root).filter(f=>f.endsWith(".ts"))){
    const ast=ts.createSourceFile(file,readFileSync(join(root,file),"utf8"),ts.ScriptTarget.Latest,true);
    function visit(node:ts.Node){
      if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier)){
        expect(node.moduleSpecifier.text).toMatch(/^(?:\.\/[a-z-]+|\.\.\/\.\.\/shared\/contracts\/(?:setup|generated)|zod)$/);
      }
      if(ts.isCallExpression(node)){
        expect(node.expression.getText(ast)).not.toMatch(/^(?:fetch|require|Date\.now|Math\.random|performance\.now)$/);
        expect(node.expression.kind).not.toBe(ts.SyntaxKind.ImportKeyword);
      }
      if(ts.isNewExpression(node)&&node.expression.getText(ast)==="Date")expect(node.arguments?.length??0).toBeGreaterThan(0);
      if(ts.isIdentifier(node)&&["process","window","document","indexedDB","XMLHttpRequest","localStorage"].includes(node.text)){
        const parent=node.parent;
        const propertyName=(ts.isPropertyAccessExpression(parent)&&parent.name===node)||(ts.isPropertyAssignment(parent)&&parent.name===node)||(ts.isPropertySignature(parent)&&parent.name===node);
        expect(propertyName,"Unexpected environment/global access in "+file).toBe(true);
      }
      ts.forEachChild(node,visit);
    }
    visit(ast);
  }
});
