"use client";
import {useEffect,useRef,useState} from "react";
import {chartLayout} from "@/lib/chart-layout";
export function useChartViewport(professional=false){
 const ref=useRef<HTMLElement>(null);
 const [width,setWidth]=useState(320);
 useEffect(()=>{const el=ref.current;if(!el)return;const update=()=>{const w=Math.floor(el.clientWidth-parseFloat(getComputedStyle(el).paddingLeft||"0")-parseFloat(getComputedStyle(el).paddingRight||"0"));if(w>0)setWidth(w);};const frame=requestAnimationFrame(update);const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(update):null;observer?.observe(el);window.addEventListener("resize",update);return()=>{cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener("resize",update);};},[]);
 return {ref,layout:chartLayout(width,professional)};
}
/** Keep the existing chart mounted; focus/scroll and sibling inertness are restored on exit. */
export function useChartFocus(ref:React.RefObject<HTMLElement|null>,active:boolean,close:()=>void){
 useEffect(()=>{const el=ref.current;if(!active||!el)return;const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;const oldOverflow=document.body.style.overflow;document.body.style.overflow="hidden";
 const changed:HTMLElement[]=[];for(let node:HTMLElement|null=el;node&&node!==document.body;node=node.parentElement){for(const sibling of Array.from(node.parentElement?.children??[])){if(sibling!==node&&sibling instanceof HTMLElement&&!sibling.inert){sibling.inert=true;changed.push(sibling);}}}
 const focusable=()=>Array.from(el.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),summary,a[href],[tabindex="0"]')).filter(x=>x.getClientRects().length>0);
 const frame=requestAnimationFrame(()=>el.querySelector<HTMLElement>("[data-chart-exit]")?.focus({preventScroll:true}));
 function key(e:KeyboardEvent){if(e.key==="Escape"){e.preventDefault();close();}if(e.key==="Tab"){const a=focusable();if(!a.length)return;const first=a[0]!,last=a.at(-1)!;if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}
 document.addEventListener("keydown",key);return()=>{cancelAnimationFrame(frame);document.removeEventListener("keydown",key);document.body.style.overflow=oldOverflow;changed.forEach(x=>x.inert=false);previous?.focus({preventScroll:true});};
 },[ref,active,close]);
}
