"use client";
export function NavAxisTick({x=0,y=0,payload}:{x?:number;y?:number;payload?:{value?:number}}){
 const t=Number(payload?.value);
 if(!Number.isFinite(t))return null;
 return <text data-testid="nav-date-tick" data-nav-time={t} x={x} y={y+12} textAnchor="middle" fontSize={10} fill="var(--pp-chart-muted,#78817b)">{new Date(t).toISOString().slice(5,10)}</text>;
}
