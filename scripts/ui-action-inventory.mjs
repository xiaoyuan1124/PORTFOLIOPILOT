/** Static JSX action-site inventory. Counts source templates, not runtime controls.
 * Candidate duplicates require human review; repeated local handlers are not
 * automatically equal destinations and contextual links may be necessary. */
import ts from "typescript";
import {readdir,readFile,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
const actions=new Set(["button","Button","GhostButton","PrimaryButton","summary","a","Dialog.Trigger","Dialog.Close","Modal","input","select","textarea"]);
async function walk(dir){const out=[];for(const entry of await readdir(dir,{withFileTypes:true})){const p=join(dir,entry.name);if(entry.isDirectory())out.push(...await walk(p));else if(/\.tsx$/.test(p))out.push(p);}return out;}
const normalize=s=>s?.replace(/\s+/g," ").trim()??"";
export function inventoryFile(path,code){
 const file=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),sites=[];
 const attr=(node,name)=>node.attributes.properties.find(p=>ts.isJsxAttribute(p)&&p.name.getText(file)===name);
 const val=(node,name)=>{const a=attr(node,name);if(!a?.initializer)return "";return ts.isStringLiteral(a.initializer)?a.initializer.text:normalize(a.initializer.getText(file));};
 function visit(n){
  if(ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n)){
   const tag=n.tagName.getText(file),role=val(n,"role");
   if(actions.has(tag)||role==="button"){
    const line=file.getLineAndCharacterOfPosition(n.getStart(file)).line+1;
    const literal=ts.isJsxOpeningElement(n)&&ts.isJsxElement(n.parent)?normalize(n.parent.children.filter(c=>ts.isJsxText(c)).map(c=>c.getText(file)).join(" ")):"";
    const label=val(n,"aria-label")||val(n,"title")||literal||val(n,"placeholder")||"(dynamic or unlabeled)";
    const handler=val(n,"onClick")||val(n,"onChange")||val(n,"href")||val(n,"onOpenChange");
    const id=val(n,"data-action-id");
    sites.push({path,line,tag,label,handler,id});
   }
  }
  ts.forEachChild(n,visit);
 }
 visit(file);return sites;
}
const paths=[...await walk("src/components"),...await walk("src/app")];
const entries=[];for(const path of paths)entries.push(...inventoryFile(path,await readFile(path,"utf8")));
const groups=(key)=>{const m=new Map();for(const r of entries){const k=key(r);if(!k)continue;const a=m.get(k)??[];a.push(r);m.set(k,a);}return [...m.entries()].filter(([,v])=>v.length>1).map(([key,sites])=>({key,sites:sites.map(({path,line,label,tag})=>({path,line,label,tag}))}));};
const result={kind:"static-source-inventory",note:"Dynamic JSX loops and conditional states expand at runtime; duplicates are review candidates, not removal instructions.",totalSites:entries.length,byComponent:paths.map(path=>({path,sites:entries.filter(r=>r.path===path).length})).sort((a,b)=>b.sites-a.sites),sameLiteralLabel:groups(r=>r.label==="(dynamic or unlabeled)"||r.label.startsWith("{")?"":r.label),sameHandlerExpression:groups(r=>r.handler),explicitActionIds:groups(r=>r.id),entries};
await mkdir("mobile-artifacts",{recursive:true});
await writeFile("mobile-artifacts/ui-action-inventory.json",JSON.stringify(result,null,2)+"\n");
console.log("UI inventory",result.totalSites,"static sites across",paths.length,"components/pages;",result.sameLiteralLabel.length,"same-label groups;",result.sameHandlerExpression.length,"same-handler candidates.");
