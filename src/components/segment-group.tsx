"use client";
import {useLayoutEffect,useRef} from "react";
/** Selected surface follows the real button geometry; works with wrapping and text resizing. */
export function SegmentGroup<T extends string>({label,items,value,onChange,className=""}:{label:string;items:readonly (readonly [T,string])[];value:T;onChange:(value:T)=>void;className?:string}){
 const root=useRef<HTMLDivElement>(null),indicator=useRef<HTMLSpanElement>(null);
 useLayoutEffect(()=>{
  const group=root.current,marker=indicator.current;if(!group||!marker)return;
  function measure(){
   if(!group||!marker)return;
   const button=group.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
   if(!button||!button.offsetWidth||!button.offsetHeight){marker.removeAttribute("data-ready");return;}
   marker.style.transform="translate("+button.offsetLeft+"px,"+button.offsetTop+"px)";
   marker.style.width=button.offsetWidth+"px";marker.style.height=button.offsetHeight+"px";
   marker.setAttribute("data-ready","true");
  }
  measure();
  if(typeof ResizeObserver==="undefined"){window.addEventListener("resize",measure);return()=>window.removeEventListener("resize",measure);}
  const observer=new ResizeObserver(measure);observer.observe(group);group.querySelectorAll("button").forEach(button=>observer.observe(button));
  return()=>observer.disconnect();
 },[value,items]);
 return <div ref={root} role="group" aria-label={label} className={"pp-segment-group "+className}><span ref={indicator} className="pp-segment-indicator" aria-hidden="true"/>{items.map(([id,name])=><button type="button" key={id} aria-pressed={value===id} onClick={()=>onChange(id)}>{name}</button>)}</div>;
}
