# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Type IIS cut notation "(n/m)" the terminal computed in ui/restriction_menu.py (moved, design §6.3a).

The terminal's enzyme list now calls `type_iis_cut_offsets`; tests/test_rendered_menus.py
(RestrictionEnzymeListSnapshotTests) proves the rendered list unchanged against a snapshot taken before the move.
"""

import json
import re
import unittest

from tests._support import PROJECT_ROOT

from analyses.restriction import type_iis_cut_offsets
from data.restriction_enzymes import TYPE_IIS_ENZYMES

SNAPSHOT = PROJECT_ROOT / "tests" / "fixtures" / "terminal" / "restriction_enzyme_lists.json"


class TypeIisCutOffsetTests(unittest.TestCase):
    def test_pairs_of_the_terminal_list_recorded_before_the_move(self):
        # The pre-move snapshot of the terminal's enzyme list prints "GGTCTC(1/5)" etc.; the expected pairs are
        # read from that fixture, not from the formula.
        listing = json.loads(SNAPSHOT.read_text(encoding="utf-8"))["with_type_iis"]
        printed = {name: (int(top), int(bottom)) for name, top, bottom in
                   re.findall(r"\d+\. (\w+) +[ACGT]+\((\d+)/(\d+)\)", listing)}
        self.assertEqual(sorted(printed), sorted(TYPE_IIS_ENZYMES))
        self.assertEqual(printed, {"BsaI": (1, 5), "BsmBI": (1, 5), "BbsI": (2, 6), "SapI": (1, 4)})
        for name, entry in TYPE_IIS_ENZYMES.items():
            with self.subTest(enzyme=name):
                self.assertEqual(type_iis_cut_offsets(entry), printed[name])


if __name__ == "__main__":
    unittest.main()
