import {spawnSync} from "node:child_process";
import {mkdirSync,writeFileSync} from "node:fs";
mkdirSync("security-artifacts",{recursive:true});
const reports={};
for(const scope of ["all","production"]){
 const run=spawnSync("npm",["audit","--json",...(scope==="production"?["--omit=dev"]:[])],{encoding:"utf8",maxBuffer:32*1024*1024,timeout:120000});
 if(run.error)throw run.error;
 let result;
 try{result=JSON.parse(run.stdout);}catch{throw Error("npm audit returned no valid JSON for "+scope);}
 writeFileSync("security-artifacts/npm-audit-"+scope+".json",JSON.stringify(result,null,2)+"\n");
 if(result.error||!result.metadata?.vulnerabilities||!result.vulnerabilities)throw Error("npm audit unavailable for "+scope);
 reports[scope]=result.metadata.vulnerabilities;
 console.log(scope+" severity counts",JSON.stringify(reports[scope]));
 for(const [name,v] of Object.entries(result.vulnerabilities)){
  if(v.severity==="high"||v.severity==="critical")console.log(scope,name,v.severity,JSON.stringify({range:v.range,fixAvailable:v.fixAvailable,via:v.via}));
 }
}
const p=reports.production;
if(p.high>0||p.critical>0){console.error("Production high/critical dependencies block web release review.");process.exitCode=1;}
if(reports.all.high>0||reports.all.critical>0)console.warn("Development/build dependency exposure still requires review; do not assume static hosting removes supply-chain risk.");
