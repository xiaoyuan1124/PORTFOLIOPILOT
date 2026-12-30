// Verified public issuer pages. These links do not imply synchronized weights.
const links:Readonly<Record<string,string>>={
 "TW:0050":"https://yuantaetfs.com/product/detail/0050/ratio",
 "TW:0056":"https://yuantaetfs.com/product/detail/0056/ratio",
 "TW:00878":"https://www.cathaysite.com.tw/ETF/detail/ECN",
};
export function officialEtfDisclosureLink(key:string){return links[key]??null;}
