# SPDX-License-Identifier: AGPL-3.0-or-later
"""`sort_articles` against the lambdas the literature menu used before the sorting moved into the engine."""

import unittest

from analyses.literature import LIMITATION_NOTES, SOURCES_TEXT, LiteratureArticle, sort_articles


def articles():
    dates = ["2019-03-01", None, "2021", "2021", "2020-12-31", "", "2021-01-01"]
    counts = [5, None, 50, 5, 0, 7, 50]
    return [LiteratureArticle(title=f"T{i}", publication_date=d, citation_count=c)
            for i, (d, c) in enumerate(zip(dates, counts))]


class SortArticlesTest(unittest.TestCase):
    def test_date_equals_the_previous_lambda(self):
        expected = articles()
        expected.sort(key=lambda a: a.publication_date or "", reverse=True)
        self.assertEqual([a.title for a in sort_articles(articles(), "date")], [a.title for a in expected])

    def test_citations_equals_the_previous_lambda(self):
        expected = articles()
        expected.sort(key=lambda a: a.citation_count or 0, reverse=True)
        self.assertEqual([a.title for a in sort_articles(articles(), "citations")], [a.title for a in expected])

    def test_relevance_keeps_the_order_and_the_argument_is_not_changed(self):
        original = articles()
        titles = [a.title for a in original]
        for sort in ("relevance", "date", "citations"):
            result = sort_articles(original, sort)
            self.assertIsNot(result, original)
            self.assertEqual([a.title for a in original], titles)
        self.assertEqual([a.title for a in sort_articles(original, "relevance")], titles)

    def test_unknown_sort(self):
        with self.assertRaisesRegex(ValueError, "sort_by must be relevance, date, or citations."):
            sort_articles(articles(), "best")

    def test_texts_are_exported_through_the_public_module(self):
        self.assertEqual(SOURCES_TEXT, "PubMed, Europe PMC, OpenAlex, Crossref")
        self.assertEqual(len(LIMITATION_NOTES), 3)


if __name__ == "__main__":
    unittest.main()
