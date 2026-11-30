/** Browser-only, invoked from navigation events or native link effects. */
export function scheduleScroll(epochRef:{current:number},y=0){
 const epoch=++epochRef.current;
 let cancelled=false;
 const eventTypes=["touchstart","wheel","keydown"] as const;
 const stop=()=>{cancelled=true;};
 if(y>0)for(const type of eventTypes)window.addEventListener(type,stop,{once:true,passive:true});
 const cleanup=()=>{for(const type of eventTypes)window.removeEventListener(type,stop);};
 const started=performance.now();
 function frame(){
  if(epoch!==epochRef.current||cancelled){cleanup();return;}
  const max=Math.max(0,document.documentElement.scrollHeight-window.innerHeight);
  if(y>max&&performance.now()-started<900){window.requestAnimationFrame(frame);return;}
  window.scrollTo({top:Math.min(y,max),behavior:"instant"});cleanup();
 }
 window.requestAnimationFrame(()=>window.requestAnimationFrame(frame));
}
