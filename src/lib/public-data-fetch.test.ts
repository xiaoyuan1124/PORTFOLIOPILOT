import {describe,it,expect,vi} from "vitest";
import {fetchPublicData} from "./public-data-fetch";
import {isOfflineBundleResponse} from "./bundled-data-status";
const url="/data/tw-quotes.json?ts=1";
describe("native public data transport",()=>{
 it("uses the same web path with no additional network request",async()=>{
  const request=vi.fn<typeof fetch>().mockResolvedValue(new Response("{}"));
  await fetchPublicData("/PORTFOLIOPILOT"+url,{cache:"no-store"},false,request);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]?.[0]).toBe("/PORTFOLIOPILOT"+url);
 });
 it("loads only current public data from the project's own static deployment",async()=>{
  const request=vi.fn<typeof fetch>().mockResolvedValue(new Response('{"now":1}'));
  const response=await fetchPublicData(url,{},true,request);
  expect(request.mock.calls[0]?.[0]).toBe("https://xiaoyuan1124.github.io/PORTFOLIOPILOT"+url);
  expect(await response.json()).toEqual({now:1});
  expect(isOfflineBundleResponse(response.headers)).toBe(false);
 });
 it("labels local bundled fallback on network failure",async()=>{
  const request=vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Response('{"old":1}'));
  const response=await fetchPublicData(url,{},true,request);
  expect(request.mock.calls[1]?.[0]).toBe(url);
  expect(isOfflineBundleResponse(response.headers)).toBe(true);
  expect(await response.json()).toEqual({old:1});
 });
 it("never forwards private or arbitrary paths and refuses aborted requests",async()=>{
  const request=vi.fn();
  await expect(fetchPublicData("/api/portfolio",{},true,request)).rejects.toThrow();
  const controller=new AbortController();controller.abort();
  await expect(fetchPublicData(url,{signal:controller.signal},true,request)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
 });
});
