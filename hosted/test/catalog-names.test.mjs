import test from 'node:test';
import assert from 'node:assert/strict';
import {isCatalogName,isCompanyName,newestFirst,DATASET_NAME} from '../mastery/catalog-names.mjs';

test('catalog names: distributable aldy-* builds rank above research catalog-vN builds', () => {
  assert.deepEqual(['catalog-v4','aldy-cfatbjlc-v1','catalog-v12','aldy-cfatbjlc-v2'].sort(newestFirst),
    ['aldy-cfatbjlc-v2','aldy-cfatbjlc-v1','catalog-v12','catalog-v4']);
  for (const ok of ['catalog-v4','aldy-cfatbjlc-v1']) assert.ok(isCatalogName(ok), ok);
  for (const bad of ['company-v1','aldy-v1','aldy-CF-v1','catalog-v0','../catalog-v4','aldy-cf/at-v1',null]) assert.ok(!isCatalogName(bad), String(bad));
  assert.ok(DATASET_NAME.test('company-v2') && DATASET_NAME.test('aldy-cfatbjlc-v1') && DATASET_NAME.test('aldy-company-lc-v1'));
});

test('company names: aldy-company-* ranks above company-vN and is never read as a problem catalog', () => {
  assert.deepEqual(['company-v2','aldy-company-lc-v1','company-v9'].sort(newestFirst),['aldy-company-lc-v1','company-v9','company-v2']);
  for (const ok of ['company-v2','aldy-company-lc-v1']) assert.ok(isCompanyName(ok), ok);
  for (const bad of ['aldy-company-v1','aldy-cfatbjlc-v1','catalog-v4','aldy-company-LC-v1']) assert.ok(!isCompanyName(bad), bad);
  assert.ok(!isCatalogName('aldy-company-lc-v1'));
});
