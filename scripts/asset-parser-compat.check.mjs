import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";

test("native asset tooling retains parser import and selectors with the patched dependency",()=>{
 const require=createRequire(import.meta.url);
 const assetRequire=createRequire(require.resolve("@capacitor/assets/package.json"));
 const parser=assetRequire("node-html-parser");
 const parse=typeof parser==="function"?parser:parser.default;
 assert.equal(typeof parse,"function");
 const doc=parse('<main><section><div class="row"><div class="column"><table><tr><td>Screen</td><td>100 pt (200 px 300)</td></tr></table></div></div></section></main>');
 const cells=doc.querySelector("main > section .row > .column table").querySelectorAll("tr > td:nth-child(2)");
 assert.equal(cells[0].innerText,"100 pt (200 px 300)");
 assert.equal(typeof require("@capacitor/assets/dist/platforms/pwa/index.js").PwaAssetGenerator,"function");
});
