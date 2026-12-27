import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { parseDsl, type SearchResponse } from '@watchindex/shared';
import { buildFilterQuery } from '../sql-builder.js';
import { createApp } from '../app.js';
import { runSchemaAndSeed } from '../seed.js';

test('buildFilterQuery parameterizes DSL safely against SQL injection', () => {
  const ast = parseDsl(`kind:movie dir:"Robert'); DROP TABLE titles;--" imdb>=7.5`);
  const built = buildFilterQuery(ast, 'u_maya', 3);
  assert.ok(!built.whereSql.includes('DROP TABLE'), 'SQL must not interpolate user input');
  assert.ok(built.args.some((a) => String(a).includes('DROP TABLE')), 'User input must stay bound as parameter');
  assert.ok(built.whereSql.includes('t.is_adult = 0'), 'isAdult=1 must be hidden by default');
});

test('Hono API serves IN default search, rom-com <= 100m EN, adult toggle, and per-user theme persistence', async () => {
  const db = createClient({ url: ':memory:' });
  await runSchemaAndSeed(db);
  const app = createApp({ db });
  const baseHeaders = {
    'content-type': 'application/json',
    'x-dev-user-email': 'maya@watchindex.local',
  };

  // 1. Default search excludes isAdult=1
  const defRes = await app.request('http://127.0.0.1:8787/api/v1/search', {
    method: 'POST',
    headers: baseHeaders,
    body: JSON.stringify({ dsl: '' }),
  });
  assert.equal(defRes.status, 200);
  const defData = (await defRes.json()) as SearchResponse;
  assert.equal(defData.hits.some((h) => h.isAdult), false, 'Default results must exclude isAdult=1');

  // 2. Comedy / rom-com <= 100m EN
  const comRes = await app.request('http://127.0.0.1:8787/api/v1/search', {
    method: 'POST',
    headers: baseHeaders,
    body: JSON.stringify({ dsl: 'kind:movie genre:comedy,rom-com max:100 lang:en' }),
  });
  const comData = (await comRes.json()) as SearchResponse;
  assert.ok(comData.meta.totalHits >= 6, `Expected >= 6 hits, got ${comData.meta.totalHits}`);
  for (const h of comData.hits) {
    assert.equal(h.originalLanguage, 'en');
    assert.ok((h.runtimeMin ?? 999) <= 100);
    assert.equal(h.isAdult, false);
  }

  // 3. Explicit adult:true reveals test record (total rises from 45 to 46)
  const adRes = await app.request('http://127.0.0.1:8787/api/v1/search', {
    method: 'POST',
    headers: baseHeaders,
    body: JSON.stringify({ dsl: 'adult:true', filter: { perPage: 100 } }),
  });
  const adData = (await adRes.json()) as SearchResponse;
  assert.equal(adData.meta.totalHits, defData.meta.totalHits + 1, 'adult:true must expose the isAdult=1 entry');
  assert.ok(adData.hits.some((h) => h.uid === 1099 && h.isAdult), 'adult:true must include uid 1099');

  // 4. Independent themeMode × colorPalette persists per user
  const patchRes = await app.request('http://127.0.0.1:8787/api/v1/me', {
    method: 'PATCH',
    headers: baseHeaders,
    body: JSON.stringify({ themeMode: 'light', colorPalette: 'sea-teal' }),
  });
  assert.equal(patchRes.status, 200);
  const patchJson = (await patchRes.json()) as { profile: { themeMode: string; colorPalette: string } };
  assert.equal(patchJson.profile.themeMode, 'light');
  assert.equal(patchJson.profile.colorPalette, 'sea-teal');

  // Verify another household user stays unaffected
  const theoRes = await app.request('http://127.0.0.1:8787/api/v1/me', {
    headers: { 'x-dev-user-email': 'leo@watchindex.local' },
  });
  const theoJson = (await theoRes.json()) as { profile: { themeMode: string; colorPalette: string } };
  assert.equal(theoJson.profile.themeMode, 'system');
  assert.equal(theoJson.profile.colorPalette, 'cobalt-slate');

  // 5. Sources status lists all 8 free sources
  const srcRes = await app.request('http://127.0.0.1:8787/api/v1/sources/status', { headers: baseHeaders });
  const srcJson = (await srcRes.json()) as { sources: Array<{ source: string }> };
  assert.equal(srcJson.sources.length, 8);

  db.close();
});

test('non-local auth enforces Access unless PUBLIC_SHARED_MODE is true, and isolates guest profiles', async () => {
  const db = createClient({ url: ':memory:' });
  await runSchemaAndSeed(db);
  const app = createApp({ db });

  // Without PUBLIC_SHARED_MODE -> 401 on non-local host
  const blockedRes = await app.request(
    'https://watchindex-api.example.workers.dev/api/v1/me',
    { method: 'GET' },
    { PUBLIC_SHARED_MODE: 'false' },
  );
  assert.equal(blockedRes.status, 401);

  // With PUBLIC_SHARED_MODE -> guests get isolated member profiles & cannot trigger admin sync
  const g1 = await app.request(
    'https://watchindex-api.example.workers.dev/api/v1/me',
    { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-guest-profile-id': 'friend_alpha_01' }, body: JSON.stringify({ themeMode: 'light', colorPalette: 'crimson-velvet' }) },
    { PUBLIC_SHARED_MODE: 'true' },
  );
  assert.equal(g1.status, 200);
  const g1Json = (await g1.json()) as { profile: { role: string; themeMode: string; colorPalette: string } };
  assert.equal(g1Json.profile.role, 'member');
  assert.equal(g1Json.profile.colorPalette, 'crimson-velvet');

  const g2 = await app.request(
    'https://watchindex-api.example.workers.dev/api/v1/me',
    { headers: { 'x-guest-profile-id': 'friend_beta_02' } },
    { PUBLIC_SHARED_MODE: 'true' },
  );
  const g2Json = (await g2.json()) as { profile: { themeMode: string; colorPalette: string } };
  assert.equal(g2Json.profile.themeMode, 'dark');
  assert.equal(g2Json.profile.colorPalette, 'projector-amber');

  const syncBlocked = await app.request(
    'https://watchindex-api.example.workers.dev/api/v1/admin/sync',
    { method: 'POST', headers: { 'x-guest-profile-id': 'friend_alpha_01' } },
    { PUBLIC_SHARED_MODE: 'true' },
  );
  assert.equal(syncBlocked.status, 403);

  db.close();
});
