import assert from 'node:assert/strict';
import test from 'node:test';
import { PALETTE_LIST, contrastRatio } from '../themes.js';
import { parseDsl, formatDsl } from '../dsl.js';
import { SEED_TITLES } from '../seed-data.js';

test('all 5 palettes × 2 modes meet WCAG AA contrast (>= 4.5:1)', () => {
  for (const pal of PALETTE_LIST) {
    for (const mode of ['dark', 'light'] as const) {
      const t = pal[mode];
      const textOnBg = contrastRatio(t.onSurface, t.surface);
      const mutedOnBg = contrastRatio(t.onSurfaceVariant, t.surface);
      const btnText = contrastRatio(t.onPrimary, t.primary);
      const primaryLink = contrastRatio(t.primaryText, t.surface);

      assert.ok(textOnBg >= 4.5, `${pal.id}/${mode} onSurface/surface = ${textOnBg}`);
      assert.ok(mutedOnBg >= 4.5, `${pal.id}/${mode} onSurfaceVariant/surface = ${mutedOnBg}`);
      assert.ok(btnText >= 4.5, `${pal.id}/${mode} onPrimary/primary = ${btnText}`);
      assert.ok(primaryLink >= 4.5, `${pal.id}/${mode} primaryText/surface = ${primaryLink}`);
    }
  }
});

test('DSL parser handles English comedies/rom-coms <= 100m', () => {
  const ast = parseDsl('kind:movie genre:comedy,rom-com max:100 lang:en');
  assert.deepEqual(ast.kinds, ['movie']);
  assert.deepEqual(ast.genres, ['Comedy']);
  assert.deepEqual(ast.subgenres, ['Rom-Com']);
  assert.equal(ast.maxRuntime, 100);
  assert.deepEqual(ast.languages, ['en']);

  const roundTrip = formatDsl(ast);
  assert.match(roundTrip, /kind:movie/);
  assert.match(roundTrip, /genre:Comedy/);
  assert.match(roundTrip, /sub:Rom-Com/);
  assert.match(roundTrip, /max:100/);
  assert.match(roundTrip, /lang:en/);
});

test('DSL parser routes kind:anime, dir:, -tag:, and adult:true', () => {
  const ast = parseDsl('kind:anime imdb>=8.5 -tag:horror dir:"Denis Villeneuve" adult:true');
  assert.deepEqual(ast.categories, ['anime']);
  assert.equal(ast.minImdb, 8.5);
  assert.deepEqual(ast.excludeTags, ['horror']);
  assert.deepEqual(ast.people, ['Denis Villeneuve']);
  assert.equal(ast.peopleRole, 'director');
  assert.equal(ast.includeAdult, true);
});

test('seed catalog contains comedy/rom-com <= 100m EN and isAdult=1 entry', () => {
  const matches = SEED_TITLES.filter(
    (t) =>
      t.kind === 'movie' &&
      !t.isAdult &&
      t.originalLanguage === 'en' &&
      (t.runtimeMin ?? 999) <= 100 &&
      (t.genres.includes('Comedy') || t.subgenres.includes('Rom-Com')),
  );
  assert.ok(matches.length >= 6, `Expected >= 6 EN comedies/rom-coms <= 100m, got ${matches.length}`);
  assert.ok(SEED_TITLES.some((t) => t.isAdult), 'Expected at least 1 isAdult=1 test record');
});
