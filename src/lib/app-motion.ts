/** Device-local visual preference, never part of financial state. */
export const APP_MOTION_KEY="portfoliopilot:motion:v1";
export const APP_MOTION_MODES=["standard","expressive","off"] as const;
export type AppMotion=typeof APP_MOTION_MODES[number];
export const APP_MOTION_LABELS:Record<AppMotion,string>={standard:"細緻",expressive:"流暢",off:"關閉"};
export function parseAppMotion(value:unknown):AppMotion{return value==="expressive"||value==="off"?value:"standard";}
