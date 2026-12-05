"use client";
import {useRef,type PointerEvent} from "react";
import {navDateAtPosition,type NavPoint} from "@/lib/nav-selection";
/** Tap selection independent of Recharts tooltip/activeLabel events.
 * Do not preventDefault, capture the pointer, or select during vertical scrolling. */
export function useNavChartTap(points:readonly NavPoint[],onSelect:(date:string)=>void){
 const start=useRef<{id:number;x:number;y:number}|null>(null);
 function down(event:PointerEvent<HTMLDivElement>){
  start.current=event.isPrimary&&event.button===0?{id:event.pointerId,x:event.clientX,y:event.clientY}:null;
 }
 function up(event:PointerEvent<HTMLDivElement>){
  const origin=start.current;start.current=null;
  if(!origin||origin.id!==event.pointerId||!event.isPrimary||Math.hypot(event.clientX-origin.x,event.clientY-origin.y)>10)return;
  const root=event.currentTarget;
  const ticks=root.querySelectorAll<SVGTextElement>('[data-testid="nav-date-tick"][data-nav-time]');
  const first=ticks[0],last=ticks[ticks.length-1];
  const line=root.querySelector<SVGLineElement>(".recharts-reference-line line");
  if(!first||!last||!line||ticks.length<2)return;
  const bounds=line.getBoundingClientRect();
  if(bounds.height<=0||event.clientY<bounds.top||event.clientY>bounds.bottom)return;
  const a=first.getBoundingClientRect(),b=last.getBoundingClientRect();
  const date=navDateAtPosition(event.clientX,{x:a.x+a.width/2,time:Number(first.dataset.navTime)},{x:b.x+b.width/2,time:Number(last.dataset.navTime)},points);
  if(date)onSelect(date);
 }
 function cancel(){start.current=null;}
 return {onPointerDownCapture:down,onPointerUpCapture:up,onPointerCancelCapture:cancel,onPointerLeave:cancel};
}
