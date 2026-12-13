import {readFile,writeFile} from 'node:fs/promises';
const catalogs={};
for(const locale of ['ko','en','ja'])catalogs[locale]=JSON.parse(await readFile(new URL(`ui/locales/${locale}.json`,import.meta.url),'utf8'));
const keys=Object.keys(catalogs.ko).sort();
for(const locale of ['en','ja'])if(JSON.stringify(Object.keys(catalogs[locale]).sort())!==JSON.stringify(keys))throw Error(`Locale key mismatch: ${locale}`);
const placeholders=value=>JSON.stringify((value.match(/\{[A-Za-z][A-Za-z0-9_]*\}/g)??[]).sort());
for(const locale of ['en','ja'])for(const key of keys)if(placeholders(catalogs[locale][key])!==placeholders(catalogs.ko[key]))throw Error(`Locale placeholder mismatch: ${locale}:${key}`);
await writeFile(new URL('../hosted/public/locale-catalog.mjs',import.meta.url),'// Generated from desktop/ui/locales/*.json by desktop/build-locales.mjs.\nexport default '+JSON.stringify(catalogs,null,2)+';\n');
