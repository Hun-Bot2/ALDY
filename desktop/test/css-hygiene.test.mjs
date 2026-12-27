// Stylesheet hygiene. Fix a style where its rule lives instead of appending an override layer:
// these checks fail on overridden (dead) declarations, selectors for classes no source emits,
// and any growth of !important.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';import {join} from 'node:path';import {fileURLToPath} from 'node:url';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
// Load order of each document (hosted/public/index.html = learning frame, desktop/ui/index.html = shell).
const DOCS={
 frame:['design-system','styles','workspace-layout','analytics','company','recommendation','usability','analysis-layout','motion','components'].map(n=>`hosted/public/${n}.css`),
 shell:['hosted/public/design-system.css','desktop/ui/style.css','hosted/public/recommendation.css','hosted/public/usability.css','hosted/public/components.css'],
};
const IMPORTANT_BUDGET=295; // lower it when you remove !important; never raise it

const SHORT={padding:['padding-top','padding-right','padding-bottom','padding-left','padding-inline','padding-block'],margin:['margin-top','margin-right','margin-bottom','margin-left','margin-inline','margin-block'],
 gap:['row-gap','column-gap'],overflow:['overflow-x','overflow-y'],inset:['top','right','bottom','left'],background:['background-color','background-image','background-position','background-size','background-repeat'],
 flex:['flex-grow','flex-shrink','flex-basis'],'border-radius':['border-top-left-radius','border-top-right-radius','border-bottom-left-radius','border-bottom-right-radius'],font:['font-size','font-weight','font-family','font-style','line-height']};
const covers=(later,earlier)=>later===earlier||(SHORT[later]??[]).includes(earlier);

function splitTop(s,sep){const out=[];let depth=0,cur='',q=null;for(const c of s){if(q){cur+=c;if(c===q)q=null;continue;}if(c==='"'||c==="'")q=c;if(c==='('||c==='[')depth++;if(c===')'||c===']')depth--;if(c===sep&&depth===0){out.push(cur);cur='';}else cur+=c;}out.push(cur);return out;}
/** Flat rules {ctx, sels, decls} of one stylesheet; @media/@supports nest, other at-rules are skipped. */
export function parseRules(source){
 const text=source.replace(/\/\*[\s\S]*?\*\//g,'');const rules=[];let i=0;
 const until=stops=>{const s=i;let depth=0,q=null;for(;i<text.length;i++){const c=text[i];if(q){if(c==='\\')i++;else if(c===q)q=null;continue;}if(c==='"'||c==="'")q=c;else if(c==='('||c==='[')depth++;else if(c===')'||c===']')depth--;else if(!depth&&stops.includes(c))break;}return text.slice(s,i);};
 const skipBlock=()=>{let depth=0;for(;i<text.length;i++){if(text[i]==='{')depth++;else if(text[i]==='}'&&--depth===0){i++;return;}}};
 const block=ctx=>{while(i<text.length){
  while(/\s/.test(text[i]??''))i++;if(i>=text.length)return;if(text[i]==='}'){i++;return;}
  const prelude=until(['{',';','}']);if(text[i]!=='{'){i++;continue;}
  if(prelude.trim().startsWith('@')){if(/^@(media|supports|container|layer)\b/.test(prelude.trim())){i++;block([...ctx,prelude.replace(/\s+/g,' ').trim()]);}else skipBlock();continue;}
  i++;const body=until(['}']);i++;
  const decls=splitTop(body,';').map(d=>d.trim()).filter(Boolean).map(d=>{const k=d.indexOf(':');const v=d.slice(k+1).trim();return {prop:d.slice(0,k).trim().toLowerCase(),important:/!\s*important$/i.test(v),text:d};});
  const sels=splitTop(prelude,',').map(s=>s.replace(/\s+/g,' ').replace(/\s*([>+~])\s*/g,'$1').trim()).filter(Boolean);
  rules.push({ctx:ctx.join(' && '),sels,decls});
 }};
 block([]);return rules;
}
const read=f=>readFileSync(join(ROOT,f),'utf8');
const files=[...new Set(Object.values(DOCS).flat())];
const parsed=Object.fromEntries(files.map(f=>[f,parseRules(read(f))]));

test('every stylesheet a document loads is in the hygiene load order',()=>{
 for(const [doc,html] of [['frame','hosted/public/index.html'],['shell','desktop/ui/index.html']]){
  const linked=[...read(html).matchAll(/href="\/([^"]+\.css)"/g)].map(m=>m[1].startsWith('desktop/')?m[1]:'hosted/public/'+m[1]);
  assert.deepEqual(linked,DOCS[doc],doc+' stylesheet order changed: update DOCS here');
 }
});

test('no declaration is fully overridden by a later rule with the same selector',()=>{
 const dead=[];
 for(const order of Object.values(DOCS)){
  const seq=order.flatMap(f=>parsed[f].map(r=>({...r,file:f})));
  seq.forEach((r,ri)=>r.decls.forEach(d=>{
   const overridden=r.sels.every(s=>seq.some((o,oi)=>oi>ri&&(o.ctx===r.ctx||o.ctx==='')&&o.sels.includes(s)&&o.decls.some(e=>covers(e.prop,d.prop)&&(e.important||!d.important))));
   if(overridden)dead.push(`${r.file.split('/').pop()} ${r.sels.join(',')} { ${d.text} }`);
  }));
 }
 // a declaration counts only when it is dead in every document that loads its file
 const counts=new Map();for(const x of dead)counts.set(x,(counts.get(x)??0)+1);
 const docsOf=name=>Object.values(DOCS).filter(o=>o.some(f=>f.endsWith('/'+name))).length;
 const always=[...counts].filter(([x,n])=>n>=docsOf(x.split(' ')[0])).map(([x])=>x);
 assert.deepEqual(always,[],'edit the original rule instead of overriding it later');
});

test('selectors only name classes and ids that some source file emits',()=>{
 const sources=[];const walk=dir=>{for(const e of readdirSync(join(ROOT,dir),{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory()){if(!['node_modules','locales','fonts','stage','target','test'].includes(e.name))walk(p);}else if(/\.(mjs|ts|html|js|rs)$/.test(e.name))sources.push(read(p));}};
 for(const d of ['hosted/public','desktop/ui','desktop/src-tauri/src'])if(existsSync(join(ROOT,d)))walk(d);
 const corpus=sources.join('\n');const esc=s=>s.replace(/[\\^$.*+?()[\]{}|-]/g,'\\$&');
 // cm-* classes come from the CodeMirror library (bundled at build time, not in the source tree).
 const emitted=tok=>/^cm-/.test(tok)||new RegExp(`(^|[^A-Za-z0-9_-])${esc(tok)}($|[^A-Za-z0-9_-])`).test(corpus)||
  tok.split('-').some((_,k,parts)=>k>0&&(new RegExp(`['"\`]([^'"\`\\n]* )?${esc(parts.slice(0,k).join('-')+'-')}(['"\`]|\\$\\{)`).test(corpus)||new RegExp(`\\}${esc('-'+parts.slice(k).join('-'))}|\\+\\s*['"\`]${esc('-'+parts.slice(k).join('-'))}['"\` ]`).test(corpus)));
 const outer=s=>{let o='',d=0;for(const c of s){if(c==='(')d++;else if(c===')')d--;else if(!d)o+=c;}return o.replace(/\[[^\]]*\]/g,'');};
 const missing=new Set();
 for(const f of files)for(const r of parsed[f])for(const s of r.sels)for(const m of outer(s).matchAll(/[.#](-?[A-Za-z_][A-Za-z0-9_-]*)/g))if(!emitted(m[1]))missing.add(`${f.split('/').pop()}: ${s}`);
 assert.deepEqual([...missing],[],'remove rules for markup that no longer exists');
});

test('!important stays within its budget',()=>{
 const n=files.reduce((sum,f)=>sum+(read(f).replace(/\/\*[\s\S]*?\*\//g,'').match(/!\s*important/gi)?.length??0),0);
 assert.ok(n<=IMPORTANT_BUDGET,`!important count ${n} > budget ${IMPORTANT_BUDGET}: fix the rule's specificity or source instead`);
});

test('words beside a tier badge are centred on it, on every screen',()=>{
 // A badge begins with an icon, so its baseline is the foot of the icon: in a line set by the baseline the words sink about 5px.
 for(const [doc,order] of Object.entries(DOCS)){
  const rules=order.flatMap(f=>parsed[f]);
  for(const name of doc==='frame'?['.platform-difficulty','.boj-level']:['.platform-difficulty']){
   const own=Object.fromEntries(rules.filter(r=>r.ctx===''&&r.sels.includes(name)).flatMap(r=>r.decls.map(d=>[d.prop,d.text.split(':')[1].trim()])));
   assert.equal(own.display,'inline-flex',`${doc} ${name}`);assert.equal(own['align-items'],'center',`${doc} ${name}`);
  }
  const again=rules.filter(r=>r.sels.some(s=>/\.(platform-difficulty|boj-level)$/.test(s))&&r.decls.some(d=>d.prop==='align-items'&&!/center/.test(d.text)));
  assert.deepEqual(again.map(r=>r.sels.join()),[]);
 }
});
