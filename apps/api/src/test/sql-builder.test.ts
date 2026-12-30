import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { parseDsl, type SearchResponse, type TitleCardSummary, type TitleDetail, type UserProfile } from '@watchindex/shared';
import { buildFilterQuery } from '../sql-builder.js';
import { createApp } from '../app.js';
import { runSchemaAndSeed } from '../seed.js';

test('buildFilterQuery parameterizes DSL safely against SQL injection', () => {
  const ast = parseDsl(`kind:movie dir:"Robert'); DROP TABLE titles;--" imdb>=7.5`);
  const built = buildFilterQuery(ast, 'u_maya');
  assert.ok(!built.whereSql.includes('DROP TABLE'), 'SQL must not interpolate user input');
  assert.ok(built.args.some((a) => String(a).includes('DROP TABLE')), 'User input must stay bound as parameter');
  assert.ok(built.whereSql.includes('t.is_adult = 0'), 'isAdult=1 must be hidden by default');
});

test('buildFilterQuery always ANDs separate genre and subgenre sections by default', () => {
  const ast = {
    ...parseDsl('kind:movie imdb>=7.5'),
    genres: ['Romance'],
    subgenres: ['Rom-Com'],
  };
  const built = buildFilterQuery(ast, 'u_maya');
  assert.equal(ast.genreMode, 'all');
  assert.equal(built.hasOrLogic, false);
  assert.match(
    built.whereSql,
    /EXISTS \(SELECT 1 FROM json_each\(t\.genres_json\)[\s\S]*\)\s+AND\s+\(\(EXISTS \(SELECT 1 FROM json_each\(t\.subgenres_json\)/,
    'Genres and Subgenres sections must default to AND',
  );
});

test('buildFilterQuery supports user-selected OR across sections and within filters with Venn AND-first ranking', async () => {
  const db = createClient({ url: ':memory:' });
  await runSchemaAndSeed(db);
  const app = createApp({ db });
  const base = 'https://watchindex-api.example.workers.dev/api/v1';
  const headers = { 'content-type': 'application/json', 'x-guest-profile-id': 'venn_qa_user' };
  const env = { PUBLIC_SHARED_MODE: 'true' };

  // 1. Genres = Romance OR Subgenres = Rom-Com -> exact AND matches must come FIRST
  const orRes = (await (
    await app.request(
      `${base}/search`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          filter: {
            kinds: ['movie'],
            genres: ['Romance'],
            subgenres: ['Rom-Com'],
            sectionJoins: { subgenres: 'any' },
            perPage: 50,
          },
        }),
      },
      env,
    )
  ).json()) as SearchResponse;

  assert.ok(orRes.meta.exactMatchCount !== undefined, 'OR query must return exactMatchCount');
  assert.ok(orRes.meta.totalHits >= orRes.meta.exactMatchCount, 'Union must be >= intersection');
  const exactCount = orRes.meta.exactMatchCount!;
  if (exactCount > 0 && exactCount < orRes.hits.length) {
    // First exactCount hits must all satisfy BOTH Romance and Rom-Com
    for (let i = 0; i < exactCount; i++) {
      const h = orRes.hits[i];
      const hasRom = h.genres.includes('Romance');
      const hasRomCom = h.subgenres.includes('Rom-Com') || (h.genres.includes('Comedy') && h.genres.includes('Romance'));
      assert.ok(hasRom && hasRomCom, `Hit #${i} (${h.title}) should be an exact AND match`);
    }
    // Hits after exactCount must satisfy only one side
    const tail = orRes.hits[exactCount];
    const tailBoth =
      tail.genres.includes('Romance') &&
      (tail.subgenres.includes('Rom-Com') || (tail.genres.includes('Comedy') && tail.genres.includes('Romance')));
    assert.ok(!tailBoth, `Tail hit (${tail.title}) should be a partial OR match`);
  }

  // 2. Metacritic, RT, AniList, and MAL score bounds compile cleanly
  const scoreBuilt = buildFilterQuery(
    parseDsl('rt>=80 mc>=75 anilist>=80 mal>=8.0'),
    'u_test',
  );
  assert.ok(scoreBuilt.whereSql.includes('t.rt_score >= ?'));
  assert.ok(scoreBuilt.whereSql.includes('t.metacritic_score >= ?'));
  assert.ok(scoreBuilt.whereSql.includes('t.anilist_score >= ?'));
  assert.ok(scoreBuilt.whereSql.includes('t.mal_score >= ?'));

  // 3. Slim search payloads: includeFacets=false & facetKeys=['kind']
  const noFacetRes = (await (
    await app.request(
      `${base}/search`,
      { method: 'POST', headers, body: JSON.stringify({ filter: { perPage: 2 }, includeFacets: false }) },
      env,
    )
  ).json()) as SearchResponse;
  assert.deepEqual(noFacetRes.facets, {});

  const kindFacetRes = (await (
    await app.request(
      `${base}/search`,
      { method: 'POST', headers, body: JSON.stringify({ filter: { perPage: 2 }, facetKeys: ['kind'] }) },
      env,
    )
  ).json()) as SearchResponse;
  assert.deepEqual(Object.keys(kindFacetRes.facets), ['kind']);

  const cards = await (await app.request(
    `${base}/search`,
    { method: 'POST', headers, body: JSON.stringify({ filter: { perPage: 2 }, view: 'cards' }) },
    env,
  )).json() as { hits: Array<TitleCardSummary & { awards?: unknown }> };
  assert.deepEqual(Object.keys(cards), ['hits']);
  assert.deepEqual(cards.hits.map((hit) => hit.uid), noFacetRes.hits.map((hit) => hit.uid));
  assert.deepEqual(Object.keys(cards.hits[0].me), ['status']);
  assert.equal(cards.hits[0].awards, undefined);

  db.close();
});

test('strict two-user isolation blocks cross-user reads/writes on lists, shelves, watch state, and theme prefs', async () => {
  const db = createClient({ url: ':memory:' });
  await runSchemaAndSeed(db);
  const app = createApp({ db });
  const env = { PUBLIC_SHARED_MODE: 'true' };

  const userA = {
    'content-type': 'application/json',
    'x-guest-profile-id': 'private_alice_01',
  };
  const userB = {
    'content-type': 'application/json',
    'x-guest-profile-id': 'private_bob_02',
  };
  const base = 'https://watchindex-api.example.workers.dev/api/v1';

  // 1. /me exposes zero other users or household array
  const meA = (await (await app.request(`${base}/me`, { headers: userA }, env)).json()) as {
    profile: UserProfile;
    household?: unknown;
  };
  assert.equal(meA.household, undefined, '/me must not expose household list');
  assert.equal(meA.profile.themePrefs.accent, '#2c5ab0');
  assert.equal(meA.profile.themePrefs.strength, 22);

  // 2. Alice saves custom theme prefs + background visibility 100%; Bob stays default
  await app.request(
    `${base}/me`,
    {
      method: 'PATCH',
      headers: userA,
      body: JSON.stringify({ themePrefs: { accent: '#5750bd', page: '#f7f6fc', adaptive: true, strength: 100, imageColor: '#a44837' } }),
    },
    env,
  );
  const meBAfter = (await (await app.request(`${base}/me`, { headers: userB }, env)).json()) as { profile: UserProfile };
  assert.equal(meBAfter.profile.themePrefs.accent, '#2c5ab0');
  assert.equal(meBAfter.profile.themePrefs.strength, 22);
  assert.equal(meBAfter.profile.themePrefs.adaptive, false);

  // 3. Alice logs a private watch note & rating on title 1001; Bob sees nothing on GET /titles/1001
  await app.request(
    `${base}/me/titles/1001`,
    { method: 'PATCH', headers: userA, body: JSON.stringify({ status: 'watched', rating: 9.5, note: 'ALICE SECRET NOTE' }) },
    env,
  );
  const bobTitle = (await (await app.request(`${base}/titles/1001`, { headers: userB }, env)).json()) as TitleDetail & {
    household?: unknown;
  };
  assert.equal(bobTitle.household, undefined, 'TitleDetail must not include household activity');
  assert.equal(bobTitle.me.status, null);
  assert.equal(bobTitle.me.rating, null);
  assert.equal(bobTitle.me.note, null);

  // 4. Alice creates a private list; Bob cannot see, add to, remove from, or delete it
  const createdList = (await (
    await app.request(`${base}/lists`, { method: 'POST', headers: userA, body: JSON.stringify({ name: 'Alice Secret List', uids: [1001] }) }, env)
  ).json()) as { listId: string };
  const bobLists = (await (await app.request(`${base}/lists`, { headers: userB }, env)).json()) as { lists: unknown[] };
  assert.equal(bobLists.lists.length, 0);
  assert.equal((await app.request(`${base}/lists/${createdList.listId}/items`, { method: 'POST', headers: userB, body: JSON.stringify({ uid: 1002 }) }, env)).status, 404);
  assert.equal((await app.request(`${base}/lists/${createdList.listId}/items/1001`, { method: 'DELETE', headers: userB }, env)).status, 404);
  assert.equal((await app.request(`${base}/lists/${createdList.listId}`, { method: 'DELETE', headers: userB }, env)).status, 404);

  // 5. Alice creates a Smart Shelf; verify live matching count, rename, and Bob gets 404 on every direct request
  const comAst = parseDsl('kind:movie genre:comedy,rom-com max:100 lang:en');
  const createdShelf = (await (
    await app.request(`${base}/saved-filters`, { method: 'POST', headers: userA, body: JSON.stringify({ name: 'Fast Comedies', description: 'Under 100m', queryAst: comAst }) }, env)
  ).json()) as { filterId: string };

  const aliceShelves = (await (await app.request(`${base}/saved-filters`, { headers: userA }, env)).json()) as {
    savedFilters: Array<{ filterId: string; name: string; count: number }>;
  };
  // Separate genres & subgenres sections now AND together (Comedy AND Rom-Com)
  assert.equal(aliceShelves.savedFilters.length, 1);
  assert.ok(aliceShelves.savedFilters[0].count >= 4, `Expected live count >= 4, got ${aliceShelves.savedFilters[0].count}`);

  // Rename works for owner
  const renameRes = await app.request(
    `${base}/saved-filters/${createdShelf.filterId}`,
    { method: 'PATCH', headers: userA, body: JSON.stringify({ name: 'Quick Laughs' }) },
    env,
  );
  assert.equal(renameRes.status, 200);
  const shelfGet = (await (await app.request(`${base}/saved-filters/${createdShelf.filterId}`, { headers: userA }, env)).json()) as {
    savedFilter: { name: string };
  };
  assert.equal(shelfGet.savedFilter.name, 'Quick Laughs');

  // Bob is completely blocked from Alice's shelf even by direct ID
  const bobShelves = (await (await app.request(`${base}/saved-filters`, { headers: userB }, env)).json()) as { savedFilters: unknown[] };
  assert.equal(bobShelves.savedFilters.length, 0);
  assert.equal((await app.request(`${base}/saved-filters/${createdShelf.filterId}`, { headers: userB }, env)).status, 404);
  assert.equal((await app.request(`${base}/saved-filters/${createdShelf.filterId}`, { method: 'PATCH', headers: userB, body: JSON.stringify({ name: 'Hacked' }) }, env)).status, 404);
  assert.equal((await app.request(`${base}/saved-filters/${createdShelf.filterId}`, { method: 'DELETE', headers: userB }, env)).status, 404);

  // Even a legacy seed admin (u_maya) cannot read or delete Alice's shelf or list
  const mayaHeaders = { 'content-type': 'application/json', 'x-dev-user-email': 'maya@watchindex.local' };
  const localBase = 'http://127.0.0.1:8787/api/v1';
  assert.equal((await app.request(`${localBase}/saved-filters/${createdShelf.filterId}`, { headers: mayaHeaders })).status, 404);
  assert.equal((await app.request(`${localBase}/saved-filters/${createdShelf.filterId}`, { method: 'DELETE', headers: mayaHeaders })).status, 404);
  assert.equal((await app.request(`${localBase}/lists/${createdList.listId}`, { method: 'DELETE', headers: mayaHeaders })).status, 404);

  // Delete works for Alice
  assert.equal((await app.request(`${base}/saved-filters/${createdShelf.filterId}`, { method: 'DELETE', headers: userA }, env)).status, 200);

  db.close();
});

test('non-local auth enforces Access unless PUBLIC_SHARED_MODE is true, and blocks guest admin sync', async () => {
  const db = createClient({ url: ':memory:' });
  await runSchemaAndSeed(db);
  const app = createApp({ db });
  const blockedRes = await app.request('https://watchindex-api.example.workers.dev/api/v1/me', {}, { PUBLIC_SHARED_MODE: 'false' });
  assert.equal(blockedRes.status, 401);
  const syncBlocked = await app.request(
    'https://watchindex-api.example.workers.dev/api/v1/admin/sync',
    { method: 'POST', headers: { 'x-guest-profile-id': 'friend_alpha_01' } },
    { PUBLIC_SHARED_MODE: 'true' },
  );
  assert.equal(syncBlocked.status, 403);

  const adRes = await app.request(
    'https://watchindex-api.example.workers.dev/api/v1/search',
    { method: 'POST', headers: { 'content-type': 'application/json', 'x-guest-profile-id': 'friend_alpha_01' }, body: JSON.stringify({ dsl: 'adult:true Adult Filter', filter: { perPage: 100 } }) },
    { PUBLIC_SHARED_MODE: 'true' },
  );
  const adData = (await adRes.json()) as SearchResponse;
  assert.ok(adData.hits.some((h) => h.uid === 1099 && h.isAdult));

  db.close();
});

test('signed Access identities preserve existing profiles and support matching email local parts', async (t) => {
  const db = createClient({ url: ':memory:' });
  t.after(() => db.close());
  await runSchemaAndSeed(db);
  const app = createApp({ db });
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'watchindex-test-key', alg: 'RS256' };
  const team = 'watchindex-test.cloudflareaccess.com';
  const issuer = `https://${team}`;
  const audience = 'watchindex-test-app';
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(String(url), `${issuer}/cdn-cgi/access/certs`);
    return Response.json({ keys: [jwk] });
  });
  const token = (email: string, aud = audience) => new SignJWT({ email })
    .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
    .setIssuer(issuer)
    .setAudience(aud)
    .setExpirationTime('5m')
    .sign(privateKey);
  const base = 'https://watchindex-api.example.workers.dev/api/v1/me';
  const env = { CF_ACCESS_TEAM_DOMAIN: team, CF_ACCESS_AUD: audience };
  const request = async (email: string, aud?: string) => app.request(base, {
    headers: { 'cf-access-jwt-assertion': await token(email, aud) },
  }, env);
  const original = await request('maya@watchindex.local');
  assert.equal(original.status, 200);
  assert.equal(((await original.json()) as { profile: UserProfile }).profile.userId, 'u_maya');
  const invited = await request('maya@example.test');
  assert.equal(invited.status, 200);
  const { profile } = await invited.json() as { profile: UserProfile };
  assert.notEqual(profile.userId, 'u_maya');
  assert.equal(((await (await request('maya@example.test')).json()) as { profile: UserProfile }).profile.userId, profile.userId);
  assert.equal((await request('maya@example.test', 'another-app')).status, 401);
  assert.equal((await app.request(base, {
    headers: { 'cf-access-authenticated-user-email': 'maya@watchindex.local' },
  }, env)).status, 401);
});
