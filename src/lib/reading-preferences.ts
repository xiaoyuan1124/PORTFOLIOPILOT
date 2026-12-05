/** Device-only appearance choices. Never stored in the financial ledger. */
export const READING_KEY="portfoliopilot:reading:v1";
export const TEXT_SCALES=[100,110,120,130] as const;
export type TextScale=typeof TEXT_SCALES[number];
export const PNL_SCHEMES=["taiwan","international","accessible"] as const;
export type PnlScheme=typeof PNL_SCHEMES[number];
export const PNL_LABELS:Record<PnlScheme,string>={taiwan:"台股紅漲綠跌",international:"國際綠漲紅跌",accessible:"藍漲橙跌"};
export type ReadingPreferences={textScale:TextScale;pnlScheme:PnlScheme};
export const DEFAULT_READING:ReadingPreferences={textScale:100,pnlScheme:"taiwan"};
export function parseReadingPreferences(raw:unknown):ReadingPreferences{
 const v=raw&&typeof raw==="object"?raw as Partial<ReadingPreferences>:{};
 return {textScale:TEXT_SCALES.includes(v.textScale as TextScale)?v.textScale!:100,pnlScheme:PNL_SCHEMES.includes(v.pnlScheme as PnlScheme)?v.pnlScheme!:"taiwan"};
}
export function applyReadingPreferences(root:HTMLElement,prefs:ReadingPreferences){
 root.dataset.ppPnl=prefs.pnlScheme;
 root.dataset.ppTextScale=String(prefs.textScale);
}
