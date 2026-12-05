import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");
function luminance(hex:string){
 const rgb=hex.match(/[a-f0-9]{2}/gi)?.map(v=>parseInt(v,16)/255);
 if(!rgb||rgb.length!==3)throw Error("Invalid RGB "+hex);
 return rgb.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i]!,0);
}
function ratio(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
function token(name:string,theme:string){
 const block=css.split("\n").find(line=>line.startsWith(theme+"{")&&line.includes("--pp-nav-stroke:"));
 const value=block?.match(new RegExp("--"+name+":(#[0-9a-f]{6})(?:;|})","i"))?.[1];
 if(!value)throw Error("Missing token "+name+" "+theme);
 return value;
}
describe("NAV and field theme contrast",()=>{
 for(const [theme,field,card] of [[":root","#f4f2ed","#ffffff"],[".dark","#202624","#151a18"],[".theme-tradescope","#0c100e","#111514"]]){
  it(theme+" has sufficient representative contrast",()=>{
   expect(ratio(token("pp-field-placeholder",theme!),field!)).toBeGreaterThanOrEqual(4.5);
   expect(ratio(token("pp-nav-stroke",theme!),card!)).toBeGreaterThanOrEqual(3);
  });
 }
 it("both home charts use the same neutral theme curve token",()=>{
  for(const file of ["overview.tsx","workbench-home.tsx"]){
   expect(readFileSync(new URL("../components/"+file,import.meta.url),"utf8")).toContain('stroke="var(--pp-nav-stroke)"');
  }
 });
});
