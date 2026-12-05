export const DENSITY_KEY="portfoliopilot:density:v1";
export const DENSITIES=["comfortable","standard","professional"] as const;
export type Density=typeof DENSITIES[number];
export const DENSITY_LABELS:Record<Density,string>={comfortable:"舒適",standard:"標準",professional:"專業"};
export function parseDensity(v:unknown):Density{return v==="comfortable"||v==="professional"?v:"standard";}
