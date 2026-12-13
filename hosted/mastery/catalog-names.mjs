// Dataset directory names. Research builds stay on the owner's machine; aldy-* builds ship in the public app.
//   problem catalog   catalog-vN (research)  aldy-<platforms>-vN (distributable), e.g. aldy-cfatbjlc-v1
//   company lists     company-vN (research)  aldy-company-<platforms>-vN (distributable), e.g. aldy-company-lc-v1
// The aldy family always ranks above the research family; within a family the higher N wins.
export const CATALOG_NAME=/^(?:catalog|aldy-[a-z]+)-v[1-9]\d*$/;
export const COMPANY_NAME=/^(?:company|aldy-company-[a-z]+)-v[1-9]\d*$/;
export const DATASET_NAME={test:name=>CATALOG_NAME.test(name)||COMPANY_NAME.test(name)};
export const isCatalogName=name=>typeof name==='string'&&CATALOG_NAME.test(name);
export const isCompanyName=name=>typeof name==='string'&&COMPANY_NAME.test(name);
const rank=name=>[name.startsWith('aldy-')?1:0,Number(name.slice(name.lastIndexOf('-v')+2))];
export function newestFirst(a,b){const [fa,na]=rank(a),[fb,nb]=rank(b);return fb-fa||nb-na||a.localeCompare(b);}
