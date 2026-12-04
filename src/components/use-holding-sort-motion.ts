"use client";
import {useLayoutEffect,useRef} from "react";
function enabled(){return document.documentElement.dataset.ppMotion!=="off"&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches;}
export function useHoldingSortMotion(sort:string){
 const listRef=useRef<HTMLDivElement>(null),before=useRef<Map<string,DOMRect>|null>(null),active=useRef<Animation[]>([]);
 function capture(){
  for(const animation of active.current)animation.cancel();active.current=[];
  if(!enabled()||!listRef.current)return;
  before.current=new Map([...listRef.current.querySelectorAll<HTMLElement>("[data-holding-motion-id]")].map(el=>[el.dataset.holdingMotionId!,el.getBoundingClientRect()]));
 }
 useLayoutEffect(()=>{
  const previous=before.current;before.current=null;
  if(!previous||!enabled()||!listRef.current)return;
  for(const el of listRef.current.querySelectorAll<HTMLElement>("[data-holding-motion-id]")){
   const old=previous.get(el.dataset.holdingMotionId!);if(!old||!el.animate)continue;
   const next=el.getBoundingClientRect(),dx=old.left-next.left,dy=old.top-next.top;
   if(Math.abs(dx)+Math.abs(dy)<2||Math.abs(dy)>window.innerHeight)continue;
   active.current.push(el.animate([{transform:"translate("+dx+"px,"+dy+"px)"},{transform:"none"}],{duration:document.documentElement.dataset.ppMotion==="expressive"?240:160,easing:"cubic-bezier(.2,.75,.25,1)"}));
  }
  return()=>{for(const a of active.current)a.cancel();active.current=[];};
 },[sort]);
 return {listRef,capture};
}
