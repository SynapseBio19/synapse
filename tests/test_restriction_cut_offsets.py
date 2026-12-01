# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Type IIS cut notation "(n/m)" the terminal computed in ui/restriction_menu.py (moved, design §6.3a).

The terminal's enzyme list now calls `type_iis_cut_offsets`; tests/test_rendered_menus.py
(RestrictionEnzymeListSnapshotTests) proves the rendered list unchanged against a snapshot taken before the move.
"""

import unittest

from analyses.restriction import type_iis_cut_offsets
from data.restriction_enzymes import TYPE_IIS_ENZYMES


class TypeIisCutOffsetTests(unittest.TestCase):
    def test_the_terminals_arithmetic_on_every_type_iis_enzyme(self):
        # The terminal printed cut_top - size and cut_bottom - size after the recognition site.
        for name, entry in TYPE_IIS_ENZYMES.items():
            size = len(entry["recognition_sequence"])
            with self.subTest(enzyme=name):
                self.assertEqual(type_iis_cut_offsets(entry), (entry["cut_top"] - size, entry["cut_bottom"] - size))


if __name__ == "__main__":
    unittest.main()
