import {describe,it,expect} from "vitest";
import {parseReadingPreferences,DEFAULT_READING,TEXT_SCALES,PNL_SCHEMES} from "./reading-preferences";
describe("reading preferences",()=>{
 it("preserves all independent validated choices",()=>{for(const textScale of TEXT_SCALES)for(const pnlScheme of PNL_SCHEMES)expect(parseReadingPreferences({textScale,pnlScheme})).toEqual({textScale,pnlScheme});});
 it("defaults safely for invalid values without interpreting strings or arbitrary scales",()=>{for(const value of [null,undefined,[],42,"invalid",{textScale:"130",pnlScheme:"red"},{textScale:500,pnlScheme:"bad"}])expect(parseReadingPreferences(value)).toEqual(DEFAULT_READING);});
 it("retains the valid half of a partly invalid preference",()=>{expect(parseReadingPreferences({textScale:120,pnlScheme:"bad"})).toEqual({textScale:120,pnlScheme:"taiwan"});});
});
