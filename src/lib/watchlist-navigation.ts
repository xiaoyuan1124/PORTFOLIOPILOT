import type {WatchlistItem} from "./types";
import {watchlistKey} from "./watchlist";
export function watchlistNavigation(items:readonly WatchlistItem[],selectedKey:string|undefined){
 const index=items.findIndex(item=>watchlistKey(item)===selectedKey);
 if(index<0)return null;
 return {index,total:items.length,current:items[index]!,previous:items[index-1],next:items[index+1]};
}
