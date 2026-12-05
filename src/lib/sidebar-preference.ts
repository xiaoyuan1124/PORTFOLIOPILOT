export const SIDEBAR_KEY="portfoliopilot:sidebar:v1";
export type SidebarMode="auto"|"expanded"|"collapsed";
export function parseSidebarMode(value:unknown):SidebarMode{return value==="expanded"||value==="collapsed"?value:"auto";}
export function nextSidebarMode(expanded:boolean):SidebarMode{return expanded?"collapsed":"expanded";}
