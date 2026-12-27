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

    def test_principal_cap_keeps_core_crew_and_top_12_cast(self) -> None:
        self.assertTrue(etl.should_keep_principal("director", 99))
        self.assertTrue(etl.should_keep_principal("composer", 50))
        self.assertTrue(etl.should_keep_principal("actor", 12))
        self.assertFalse(etl.should_keep_principal("actor", 13))

    def test_tmdb_append_to_response_uses_literal_slash(self) -> None:
        url = etl.build_tmdb_detail_url("movie", 843, "KEY")
        self.assertIn("watch/providers", url)
        self.assertNotIn("watch%2Fproviders", url)

    def test_extracts_tmdb_and_anilist_image_urls(self) -> None:
        p, b = etl.extract_tmdb_image_paths({"poster_path": "/abc.jpg", "backdrop_path": "/xyz.jpg"})
        self.assertEqual(p, "/abc.jpg")
        self.assertEqual(b, "/xyz.jpg")
        self.assertEqual(etl.extract_tmdb_image_paths({"poster_path": "bad"}), (None, None))
        cover = etl.parse_anilist_cover_url(
            {"data": {"Media": {"coverImage": {"large": "https://s4.anilist.co/file/cover.jpg"}}}}
        )
        self.assertEqual(cover, "https://s4.anilist.co/file/cover.jpg")

    def test_safety_gates_block_oversized_and_big_drops(self) -> None:
        ok, errs = etl.check_safety_gates(450000, 460000, 3100.0)
        self.assertTrue(ok, errs)
        ok_big, errs_big = etl.check_safety_gates(700000, 460000, 4500.0)
        self.assertFalse(ok_big)
        self.assertTrue(any("4200 MB" in e for e in errs_big))
        ok_drop, errs_drop = etl.check_safety_gates(100000, 400000, 700.0)
        self.assertFalse(ok_drop)
        self.assertTrue(any("10% guard" in e for e in errs_drop))


if __name__ == "__main__":
    unittest.main()
