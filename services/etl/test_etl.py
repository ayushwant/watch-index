import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import watchindex_etl as etl  # noqa: E402


class TestWatchIndexEtl(unittest.TestCase):
    def test_filters_episode_and_videogame_keeps_movies_and_series(self) -> None:
        self.assertIsNone(etl.normalize_kind("tvEpisode"))
        self.assertIsNone(etl.normalize_kind("videoGame"))
        self.assertEqual(etl.normalize_kind("movie"), "movie")
        self.assertEqual(etl.normalize_kind("tvSeries"), "series")
        self.assertEqual(etl.normalize_kind("tvMiniSeries"), "miniseries")

    def test_weighted_and_hidden_gem_scores(self) -> None:
        w = etl.compute_weighted_score(8.8, 500000)
        assert w is not None
        self.assertGreater(w, 8.6)
        gem_indie = etl.compute_hidden_gem_score(8.1, 18000)
        gem_blockbuster = etl.compute_hidden_gem_score(8.1, 1800000)
        assert gem_indie is not None and gem_blockbuster is not None
        self.assertGreater(gem_indie, gem_blockbuster)

    def test_romcom_subgenre_and_pacing_tone(self) -> None:
        rules = etl.load_subgenre_rules(pathlib.Path(__file__).resolve().parent / "subgenre_map.yaml")
        subs = etl.derive_subgenres(["Comedy", "Romance"], ["paris", "cozy"], rules)
        self.assertIn("Rom-Com", subs)
        self.assertIn("Cozy", subs)
        pacing, tone = etl.estimate_pacing_tone(["Comedy", "Romance"], subs, rules)
        self.assertLess(tone, 40)
        self.assertGreaterEqual(pacing, 5)

    def test_principal_cap_and_character_parser(self) -> None:
        self.assertTrue(etl.should_keep_principal("director", 99))
        self.assertTrue(etl.should_keep_principal("composer", 50))
        self.assertTrue(etl.should_keep_principal("actor", 12))
        self.assertFalse(etl.should_keep_principal("actor", 13))
        self.assertEqual(etl.normalize_credit_role("actress"), "actor")
        self.assertIsNone(etl.normalize_credit_role("producer"))
        self.assertEqual(etl.parse_character_name('["Chow Mo-wan"]'), "Chow Mo-wan")
        self.assertIsNone(etl.parse_character_name("\\N"))

    def test_tmdb_append_to_response_uses_literal_slash(self) -> None:
        m_url = etl.build_tmdb_detail_url("movie", 843, "KEY")
        t_url = etl.build_tmdb_detail_url("tv", 209867, "KEY")
        self.assertIn("watch/providers", m_url)
        self.assertNotIn("watch%2Fproviders", m_url)
        self.assertIn("release_dates", m_url)
        self.assertIn("content_ratings", t_url)

    def test_extracts_full_tmdb_enrichment_and_anime_detection(self) -> None:
        rules = etl.load_subgenre_rules(pathlib.Path(__file__).resolve().parent / "subgenre_map.yaml")
        payload = {
            "id": 843,
            "poster_path": "/abc.jpg",
            "backdrop_path": "/xyz.jpg",
            "original_language": "cn",
            "origin_country": ["HK"],
            "overview": "Two neighbors in 1962 Hong Kong.",
            "release_date": "2000-09-29",
            "status": "Released",
            "vote_average": 8.1,
            "budget": 5000000,
            "revenue": 15000000,
            "keywords": {"keywords": [{"name": "longing"}, {"name": "slow burn"}]},
            "production_companies": [{"name": "Jet Tone Films"}],
            "watch/providers": {
                "results": {
                    "IN": {"flatrate": [{"provider_name": "MUBI"}]},
                    "US": {"flatrate": [{"provider_name": "Max"}]},
                }
            },
            "release_dates": {
                "results": [
                    {"iso_3166_1": "IN", "release_dates": [{"certification": "U/A"}]},
                    {"iso_3166_1": "US", "release_dates": [{"certification": "PG"}]},
                ]
            },
        }
        enr = etl.extract_tmdb_enrichment(payload, is_tv=False, existing_genres=["Drama", "Romance"], rules=rules)
        self.assertEqual(enr["original_language"], "cn")
        self.assertEqual(enr["roi_ratio"], 3.0)
        self.assertIn(("IN", "MUBI", "flatrate"), enr["providers"])
        self.assertIn(("IN", "U/A"), enr["certs"])
        self.assertIn("Slow Burn", enr["subgenres"])
        self.assertEqual(enr["studios"], ["Jet Tone Films"])

        # Japanese animation routes to anime category
        anime_cats = etl.derive_category_tags(["Animation", "Fantasy"], ["JP"], is_tv=True)
        self.assertEqual(anime_cats, ["anime"])

        # AniList cover parser
        cover = etl.parse_anilist_cover_url(
            {"data": {"Media": {"coverImage": {"large": "https://s4.anilist.co/file/cover.jpg"}}}}
        )
        self.assertEqual(cover, "https://s4.anilist.co/file/cover.jpg")

    def test_build_facet_count_statements_covers_both_adult_modes(self) -> None:
        stmts = etl.build_facet_count_statements()
        self.assertEqual(stmts[0][0], "DELETE FROM facet_counts")
        args_seen = {s[1][0] for s in stmts[1:]}
        self.assertEqual(args_seen, {0, 1})
        joined_sql = "\n".join(s[0] for s in stmts)
        for key in ("kind", "category", "genre", "subgenre", "language", "country", "provider_", "cert_", "award", "studio"):
            self.assertIn(key, joined_sql)

    def test_build_credits_insert_sql_uses_sqlite_cte_values(self) -> None:
        import sqlite3

        sql = etl.build_credits_insert_sql(2)
        self.assertIn("WITH v(imdb_id, pname, role, char_name, billing) AS (VALUES", sql)
        con = sqlite3.connect(":memory:")
        con.execute("CREATE TABLE titles (uid INTEGER PRIMARY KEY, imdb_id TEXT UNIQUE)")
        con.execute("CREATE TABLE people (person_id INTEGER PRIMARY KEY, name TEXT UNIQUE)")
        con.execute("CREATE TABLE title_credits (uid INTEGER, person_id INTEGER, role TEXT, character_name TEXT, billing_order INTEGER, PRIMARY KEY(uid, person_id, role))")
        con.execute("INSERT INTO titles VALUES (1001, 'tt0118694')")
        con.execute("INSERT INTO people VALUES (1, 'Wong Kar-wai'), (2, 'Tony Leung')")
        con.execute(sql, ("tt0118694", "Wong Kar-wai", "director", None, 1, "tt0118694", "Tony Leung", "actor", "Chow Mo-wan", 2))
        self.assertEqual(con.execute("SELECT COUNT(*) FROM title_credits").fetchone()[0], 2)
        con.close()

    def test_safety_gates_block_oversized_and_big_drops(self) -> None:
        ok, errs = etl.check_safety_gates(100000, 90000, 600.0)
        self.assertTrue(ok, errs)
        ok_big, errs_big = etl.check_safety_gates(700000, 460000, 4500.0)
        self.assertFalse(ok_big)
        self.assertTrue(any("4200 MB" in e for e in errs_big))
        ok_drop, errs_drop = etl.check_safety_gates(100000, 400000, 700.0)
        self.assertFalse(ok_drop)
        self.assertTrue(any("10% guard" in e for e in errs_drop))


if __name__ == "__main__":
    unittest.main()
