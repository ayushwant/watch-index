import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOG_PALETTES,
  DEFAULT_THEME_PREFS,
  buildCatalogThemeTokens,
  contrastRatio,
  ensureReadableAccent,
  relativeLuminance,
} from '../themes.js';
import { parseDsl, formatDsl } from '../dsl.js';
import { SEED_TITLES } from '../seed-data.js';

test('all Catalog presets and custom colors guarantee readable contrast', () => {
  for (const preset of CATALOG_PALETTES) {
    const tokens = buildCatalogThemeTokens(
      { accent: preset.accent, page: preset.page, adaptive: false, imageColor: '' },
      false,
    );
    assert.ok(contrastRatio(tokens.onSurface, tokens.surface) >= 4.5, `${preset.name} body contrast`);
    assert.ok(contrastRatio(tokens.onSurfaceVariant, tokens.surface) >= 4.5, `${preset.name} muted contrast`);
    assert.ok(contrastRatio(tokens.onPrimary, tokens.primary) >= 4.5, `${preset.name} button contrast`);
    assert.ok(relativeLuminance(tokens.surface) >= 0.82, `${preset.name} airy light page`);
  }

  // Adaptive image color matching stays readable even for bright yellow/white colors
  const brightAccent = ensureReadableAccent('#f5f060');
  assert.ok(contrastRatio('#ffffff', brightAccent) >= 5.2, `bright adaptive accent adjusted: ${brightAccent}`);

  // Adaptive off strictly uses selected palette even when imageColor is present
  const nonAdaptive = buildCatalogThemeTokens(
    { ...DEFAULT_THEME_PREFS, accent: '#5750bd', page: '#f7f6fc', adaptive: false, imageColor: '#a44837' },
    true,
  );
  assert.equal(nonAdaptive.primary, ensureReadableAccent('#5750bd'));

  const adaptive = buildCatalogThemeTokens(
    { ...DEFAULT_THEME_PREFS, accent: '#5750bd', page: '#f7f6fc', adaptive: true, imageColor: '#a44837' },
    true,
  );
  assert.equal(adaptive.primary, ensureReadableAccent('#a44837'));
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

test('DSL parser routes kind:anime, dir:, -tag:, adult:true, and keeps unwatched personal', () => {
  const ast = parseDsl('kind:anime imdb>=8.5 -tag:horror dir:"Denis Villeneuve" adult:true unwatched:all');
  assert.deepEqual(ast.categories, ['anime']);
  assert.equal(ast.minImdb, 8.5);
  assert.deepEqual(ast.excludeTags, ['horror']);
  assert.deepEqual(ast.people, ['Denis Villeneuve']);
  assert.equal(ast.peopleRole, 'director');
  assert.equal(ast.includeAdult, true);
  assert.equal(ast.watchStatus, 'unwatched');
  assert.doesNotMatch(formatDsl(ast), /unwatched:all/);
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
