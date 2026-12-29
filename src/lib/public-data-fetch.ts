import {Capacitor} from "@capacitor/core";
import {OFFLINE_BUNDLE_CACHE_HEADER} from "./bundled-data-status";

const PUBLIC_ORIGIN="https://xiaoyuan1124.github.io/PORTFOLIOPILOT";

// Local-first refers to private account state. Published market caches are
// public, read-only files; native app assets must not remain frozen until the
// next binary release. Never send private account data or arbitrary paths.
export async function fetchPublicData(path:string,options:RequestInit={},native=Capacitor.isNativePlatform(),request:typeof fetch=fetch):Promise<Response>{
 if(!native)return request(path,options);
 if(!/^\/data\/[a-z0-9-]+(?:\/[a-z0-9-]+)?\.json(?:\?(?:ts=\d+|generation=[a-zA-Z0-9%:._-]+))?$/.test(path))throw Error("不支援的公開資料路徑");
 if(options.signal?.aborted)throw new DOMException("Aborted","AbortError");
 const controller=new AbortController();
 const abort=()=>controller.abort();
 options.signal?.addEventListener("abort",abort,{once:true});
 const timeout=setTimeout(abort,12000);
 try{
  const response=await request(PUBLIC_ORIGIN+path,{...options,method:"GET",body:undefined,credentials:"omit",signal:controller.signal});
  if(options.signal?.aborted)throw new DOMException("Aborted","AbortError");
  if(response.ok)return response;
 }catch(error){
  if(options.signal?.aborted)throw error;
 }finally{
  clearTimeout(timeout);
  options.signal?.removeEventListener("abort",abort);
 }
 if(options.signal?.aborted)throw new DOMException("Aborted","AbortError");
 const local=await request(path,options);
 if(!local.ok)return local;
 const headers=new Headers(local.headers);
 headers.set(OFFLINE_BUNDLE_CACHE_HEADER,"offline");
 return new Response(local.body,{status:local.status,statusText:local.statusText,headers});
}
