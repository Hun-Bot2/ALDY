import {FACTOR_COLORS} from '../ui/recommendation/colors.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {REASON_SYMBOLS,reasonSymbols,GLYPH_HALO} from '../ui/recommendation/symbols.ts';

test('reason glyphs summarize only the strongest verified positive factors with stable tie ordering',()=>{
 const item={scoreState:'available',factors:[{id:'D',value:.4},{id:'C',value:.2},{id:'F',value:.3},{id:'K',value:0}]};
 assert.deepEqual(reasonSymbols(item),['D','F']);
 assert.deepEqual(reasonSymbols({...item,factors:[{id:'D',value:1},{id:'C',value:1}]}),['C','D']);
 assert.deepEqual(reasonSymbols({scoreState:'available',factors:[]}),['zero']);
 assert.deepEqual(reasonSymbols({scoreState:'missing',factors:[]}),['unknown']);
 for(const id of reasonSymbols(item)){assert.ok(REASON_SYMBOLS[id].label);assert.ok(REASON_SYMBOLS[id].path);}
});
test('shared node/legend icon foregrounds have sufficient contrast without changing category colors',()=>{
 const luminance=hex=>{const c=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
 for(const [id,symbol]of Object.entries(REASON_SYMBOLS)){
  // White interior on every icon; the dark halo (not the fill) carries the >=3:1 edge contrast.
  assert.equal(symbol.ink,'#FFFFFF',id+' white glyph');
  const a=luminance(GLYPH_HALO),b=luminance(symbol.ink),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  assert.ok(ratio>=3,id+' glyph halo contrast');
 }
 for(const [id,color]of Object.entries(FACTOR_COLORS))if(id in REASON_SYMBOLS)assert.equal(REASON_SYMBOLS[id].color,color);
});
