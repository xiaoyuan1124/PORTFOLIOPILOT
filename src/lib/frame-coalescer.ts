/** Last-value frame batching, with explicit flush/cancel for gestures. No browser globals at module load. */
export function createFrameCoalescer<T>(schedule:(callback:()=>void)=>number,cancelFrame:(id:number)=>void,apply:(value:T)=>void){
 let frame:number|null=null;
 let pending:{value:T}|null=null;
 function deliver(){frame=null;const next=pending;pending=null;if(next)apply(next.value);}
 return {
  push(value:T){pending={value};if(frame===null)frame=schedule(deliver);},
  flush(){if(frame!==null)cancelFrame(frame);deliver();},
  cancel(){if(frame!==null)cancelFrame(frame);frame=null;pending=null;}
 };
}
