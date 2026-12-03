import {readFile,writeFile,rename} from "node:fs/promises";
import {buildMaterialEventSummary} from "./lib/material-event-summary.mjs";
const input=await readFile("public/data/tw-material-events.json","utf8");
const compact=JSON.stringify(buildMaterialEventSummary(JSON.parse(input)))+"\n";
const target="public/data/tw-material-event-summary.json";
await writeFile(target+".tmp",compact,"utf8");
await rename(target+".tmp",target);
console.log("Material event summary bytes",JSON.stringify({full:Buffer.byteLength(input),summary:Buffer.byteLength(compact),saved:Buffer.byteLength(input)-Buffer.byteLength(compact)}));
