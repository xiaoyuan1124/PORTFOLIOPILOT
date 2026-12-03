import {z} from "zod";
const market=z.enum(["TWSE","TPEx"]);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const source=z.object({name:z.string(),market,url:z.string(),fetchedAt:z.string(),rowCount:z.number().int().nonnegative()});
const row=z.object({market,code:z.string().min(1),name:z.string(),publishedDate:date,publishedTime:z.string().regex(/^\d{2}:\d{2}:\d{2}$/),factDate:date.nullable(),rule:z.string(),subject:z.string().min(1),detail:z.string()});
const schema=z.object({generatedAt:z.string(),retentionDays:z.number().int().positive(),sources:z.array(source),rows:z.array(row)});
export function buildMaterialEventSummary(input){
 const parsed=schema.parse(input);
 const seen=new Set(),rows=[];
 for(const r of parsed.rows){
  const key=JSON.stringify([r.market,r.code,r.publishedDate,r.publishedTime,r.subject,r.detail]);
  if(seen.has(key))continue;
  seen.add(key);
  rows.push({eventId:rows.length,market:r.market,code:r.code,name:r.name,publishedDate:r.publishedDate,publishedTime:r.publishedTime,subject:r.subject});
 }
 return {version:1,generatedAt:parsed.generatedAt,retentionDays:parsed.retentionDays,sources:parsed.sources,rows};
}
