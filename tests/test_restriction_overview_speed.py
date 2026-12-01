"""The faster restriction overview gives exactly the former results (2026-12-01).

analyze_restriction_site() validated and normalized the WHOLE sequence
several times for every site it analyzed (and searched the full match list
for the site), so analyze_enzyme(), create_restriction_map() and with them
the whole restriction overview cost O(sites x length); on the 4.6 Mb
E. coli genome it did not finish within 600 s. The sequence is now
validated once per call and the per-site records are built from the
validated sequence.

The three functions below are the former code, verbatim (commit df5f144,
analyses/_restriction/sites.py and digest.py). They are patched into the
module namespaces, so every other function (find_unique_cutters,
find_internal_sites, recommend_enzyme_pairs, analyze_restriction, ...) runs
the former call chain; the canonical JSON (or the exception type and
message) must be identical on random sequences with IUPAC codes, lower
case, invalid symbols, both topologies and random enzyme subsets.
"""

import hashlib
import json
import random
import unittest
from pathlib import Path
from unittest import mock

from tests import _support  # noqa: F401  (blocks network and input())
import analyses._restriction.api as api_module
import analyses._restriction.compatibility as compat_module
import analyses._restriction.digest as digest_module
import analyses._restriction.sites as sites_module
from analyses._restriction.sites import (
    _normalize_restriction_sequence,
    _require_valid_restriction_sequence,
    _site_match_for_position,
    calculate_cut_positions,
    find_restriction_site_matches,
    get_overhang_sequence,
)
from core import api
from data.restriction_enzymes import RESTRICTION_ENZYMES, get_restriction_enzyme

FIXTURES = Path(__file__).parent / "fixtures"


# ----- former code, commit df5f144 -------------------------------------------

def former_analyze_restriction_site(sequence, enzyme_name, site_position, topology="linear"):
    sequence = _require_valid_restriction_sequence(sequence)
    enzyme = get_restriction_enzyme(enzyme_name)

    if enzyme is None:
        raise ValueError(
            f"Unknown restriction enzyme: {enzyme_name}"
        )

    recognition = _normalize_restriction_sequence(
        enzyme.get("recognition_sequence", "")
    )

    circular = str(topology).lower() == "circular"
    length = len(sequence)
    search_space = sequence
    if circular and length >= len(recognition):
        search_space = sequence + sequence[:len(recognition) - 1]
        if site_position >= length:
            raise ValueError(
                "Site positions on a circular sequence must lie within the sequence."
            )

    if not _site_match_for_position(
        search_space,
        site_position,
        recognition,
    ):
        raise ValueError(
            "The specified position does not contain a compatible recognition site."
        )

    matches = find_restriction_site_matches(
        sequence,
        enzyme_name,
        topology=topology,
    )
    match = next(
        (
            item
            for item in matches
            if item["position"] == site_position
        ),
        None,
    )

    cuts = calculate_cut_positions(
        site_position,
        enzyme,
    )

    overhang = get_overhang_sequence(
        search_space,
        site_position,
        enzyme,
    )

    is_blunt = bool(
        enzyme.get("is_blunt", False)
        or cuts["top_cut"] == cuts["bottom_cut"]
    )

    overhang_type = str(
        enzyme.get(
            "overhang_type",
            "Blunt" if is_blunt else "Unknown",
        )
    )

    site_end = site_position + len(recognition)
    top_cut = cuts["top_cut"]
    bottom_cut = cuts["bottom_cut"]
    if circular:
        site_end = (site_end - 1) % length + 1
        top_cut %= length
        bottom_cut %= length

    return {
        "enzyme": enzyme_name,
        "recognition_sequence": recognition,
        "site_position": site_position + 1,
        "site_position_0based": site_position,
        "site_end": site_end,
        "site_end_1based": site_end,
        "top_cut": top_cut + 1,
        "top_cut_0based": top_cut,
        "bottom_cut": bottom_cut + 1,
        "bottom_cut_0based": bottom_cut,
        "overhang_type": overhang_type,
        "overhang_length": cuts["overhang_length"],
        "overhang_sequence": overhang,
        "is_blunt": is_blunt,
        "cut_type": "Blunt" if is_blunt else "Sticky",
        "match_status": (
            match["status"] if match else "UNKNOWN"
        ),
        "ambiguity_dependent": bool(
            match and match["status"] == "POSSIBLE"
        ),
    }


def former_analyze_enzyme(sequence, enzyme_name, topology="linear"):
    sequence = _require_valid_restriction_sequence(sequence)
    enzyme = get_restriction_enzyme(enzyme_name)

    if enzyme is None:
        raise ValueError(
            f"Unknown restriction enzyme: {enzyme_name}"
        )

    matches = find_restriction_site_matches(
        sequence,
        enzyme_name,
        topology=topology,
    )

    sites = [
        former_analyze_restriction_site(
            sequence,
            enzyme_name,
            match["position"],
            topology=topology,
        )
        for match in matches
    ]

    confirmed_count = sum(
        site["match_status"] == "CONFIRMED"
        for site in sites
    )
    possible_count = sum(
        site["match_status"] == "POSSIBLE"
        for site in sites
    )

    return {
        "enzyme": enzyme_name,
        "recognition_sequence": _normalize_restriction_sequence(
            enzyme.get("recognition_sequence", "")
        ),
        "site_count": len(sites),
        "confirmed_site_count": confirmed_count,
        "possible_site_count": possible_count,
        "sites": sites,
        "cut_type": (
            "Blunt"
            if enzyme.get("is_blunt", False)
            else "Sticky"
        ),
        "overhang_type": str(
            enzyme.get("overhang_type", "Unknown")
        ),
        "overhang_length": int(
            enzyme.get(
                "overhang_length",
                0,
            )
        ),
        "database_valid": True,
    }


def former_create_restriction_map(sequence, enzyme_names=None, topology="linear"):
    sequence = _require_valid_restriction_sequence(sequence)

    if enzyme_names is None:
        enzyme_names = list(RESTRICTION_ENZYMES.keys())

    enzyme_names = list(dict.fromkeys(enzyme_names))
    sites = []

    for enzyme_name in enzyme_names:
        if get_restriction_enzyme(enzyme_name) is None:
            continue

        for match in find_restriction_site_matches(
            sequence,
            enzyme_name,
            topology=topology,
        ):
            site = former_analyze_restriction_site(
                sequence,
                enzyme_name,
                match["position"],
                topology=topology,
            )
            site["wraps_origin"] = match["wraps_origin"]
            sites.append(site)

    sites.sort(
        key=lambda site: (
            site["site_position_0based"],
            site["enzyme"],
        )
    )

    return sites


# ----- helpers ----------------------------------------------------------------

def former_code():
    """Patch the former functions into every namespace that calls them."""
    patches = []
    for module in (sites_module, digest_module, compat_module, api_module):
        for name, former in (("analyze_restriction_site", former_analyze_restriction_site),
                             ("analyze_enzyme", former_analyze_enzyme),
                             ("create_restriction_map", former_create_restriction_map)):
            if hasattr(module, name):
                patches.append(mock.patch.object(module, name, former))
    return _Stack(patches)


class _Stack:
    def __init__(self, patches):
        self.patches = patches

    def __enter__(self):
        for patch in self.patches:
            patch.start()
        return self

    def __exit__(self, *exc):
        for patch in reversed(self.patches):
            patch.stop()


def outcome(function, *args, **kwargs):
    """Canonical JSON of the result, or the exception type and message."""
    try:
        return json.dumps(function(*args, **kwargs), sort_keys=True, default=str)
    except Exception as exc:  # noqa: BLE001 - the exception is the compared outcome
        return f"{type(exc).__name__}: {exc}"


def compare(test, function, *args, **kwargs):
    new = outcome(function, *args, **kwargs)
    with former_code():
        old = outcome(function, *args, **kwargs)
    test.assertEqual(old, new, f"{function.__name__} {args[1:]} {kwargs}")
    return new


def browser_analysis(sequence, topology):
    """The data of core.api.restriction_analysis (the browser's entry point)."""
    return api.restriction_analysis(sequence, None, topology=topology).data


def sha(function, *args, **kwargs):
    return hashlib.sha256(outcome(function, *args, **kwargs).encode()).hexdigest()


def read_fasta(path):
    lines = Path(path).read_text().splitlines()
    return "".join(line.strip() for line in lines if line and not line.startswith(">"))


def random_sequence(rng, origin_site=False):
    length = rng.choice([0, 1, 2, 3, 5, 6, 8, 12, 40, 150, 400, 1200, 1500, rng.randint(0, 1500)])
    alphabet = rng.choice(["ACGT", "ACGT", "ACGT", "acgt", "ACGTN", "ACGTRYSWKMBDHVN", "acgtnACGT", "ACGTX"])
    seq = "".join(rng.choice(alphabet) for _ in range(length))
    # plant real sites so that most sequences cut
    for _ in range(rng.randint(0, 4)):
        name = rng.choice(sorted(RESTRICTION_ENZYMES))
        site = RESTRICTION_ENZYMES[name]["recognition_sequence"].replace("N", rng.choice("ACGT"))
        if length > len(site):
            at = rng.randint(0, length - len(site))
            seq = seq[:at] + site + seq[at + len(site):]
    if origin_site and length >= 12:
        # a site that spans the origin: its tail at the start, its head at the end
        site = "GAATTC"
        cut = rng.randint(1, len(site) - 1)
        seq = site[cut:] + seq[len(site) - 1:-cut] + site[:cut] if length > len(site) else seq
    if rng.random() < 0.1 and seq:
        seq = " ".join([seq[: len(seq) // 2], seq[len(seq) // 2:]])
    return seq


class RestrictionOverviewSpeedTests(unittest.TestCase):
    def test_random_sequences_give_identical_results(self):
        rng = random.Random(20261201)
        all_enzymes = sorted(RESTRICTION_ENZYMES)
        compared_sites = origin_sites = 0
        for index in range(80):
            topology = rng.choice(["linear", "circular", "circular", "Linear", "bogus"]) if index % 4 else "circular"
            sequence = random_sequence(rng, origin_site=topology == "circular")
            subset = rng.sample(all_enzymes, rng.randint(1, len(all_enzymes)))
            with self.subTest(length=len(sequence), topology=topology):
                for enzymes in (None, subset):
                    compare(self, api_module.analyze_restriction, sequence, enzymes, topology)
                    compare(self, digest_module.create_restriction_map, sequence, enzymes, topology)
                    compare(self, digest_module.find_internal_sites, sequence, enzymes, topology)
                    compare(self, digest_module.find_unique_cutters, sequence, enzymes, topology)
                    compare(self, compat_module.recommend_enzyme_pairs, sequence, enzymes, 5, topology)
                    compare(self, digest_module.perform_digest, sequence, enzymes or all_enzymes, topology)
                compare(self, api_module.run_restriction_analysis, sequence, subset, topology)
                name = rng.choice(all_enzymes)
                compare(self, sites_module.analyze_enzyme, sequence, name, topology)
                # guard: the comparison must have had sites to compare, origin-spanning ones included
                try:
                    sites = digest_module.create_restriction_map(sequence, None, topology)
                except ValueError:
                    continue
                compared_sites += len(sites)
                origin_sites += sum(1 for site in sites if site["wraps_origin"])
        self.assertGreater(compared_sites, 500)
        self.assertGreater(origin_sites, 8)

    def test_single_site_analysis_matches_for_any_position(self):
        rng = random.Random(7)
        names = sorted(RESTRICTION_ENZYMES)
        for _ in range(40):
            sequence = random_sequence(rng) or "GAATTC"
            topology = rng.choice(["linear", "circular"])
            name = rng.choice(names + ["NoSuchEnzyme"])
            for position in {0, max(len(sequence) - 1, 0), len(sequence), len(sequence) + 3, -1,
                             rng.randint(0, max(len(sequence), 1))}:
                with self.subTest(length=len(sequence), name=name, position=position):
                    compare(self, sites_module.analyze_restriction_site, sequence, name, position, topology)

    def test_every_found_site_is_analyzed_identically(self):
        rng = random.Random(11)
        for _ in range(12):
            sequence = "".join(rng.choice("ACGTN") for _ in range(rng.randint(20, 1200)))
            for topology in ("linear", "circular"):
                for name in sorted(RESTRICTION_ENZYMES):
                    for match in find_restriction_site_matches(sequence, name, topology=topology)[:3]:
                        compare(self, sites_module.analyze_restriction_site, sequence, name,
                                match["position"], topology)

    def test_invalid_input_keeps_type_and_message(self):
        for sequence in ("", "   ", "ACGX", "GAATTC1", None, 42, "GAATTC\nGAATTC"):
            for topology in ("linear", "circular"):
                for function in (api_module.analyze_restriction, digest_module.create_restriction_map,
                                 digest_module.find_internal_sites, sites_module.analyze_enzyme):
                    args = (sequence, "EcoRI", topology) if function is sites_module.analyze_enzyme \
                        else (sequence, None, topology)
                    compare(self, function, *args)
        compare(self, api_module.analyze_restriction, "GAATTC", ["EcoRI", "Nope"], "linear")
        compare(self, sites_module.analyze_enzyme, "GAATTC", "Nope", "linear")

    def test_browser_api_matches_on_puc19(self):
        # The 20/50/150-kb E. coli and genome comparisons are in
        # scripts/benchmarks/restriction_overview_speed.py (the former code is quadratic).
        sequence = read_fasta(FIXTURES / "pUC19_L09137.2.fasta")
        for topology in ("linear", "circular"):
            with self.subTest(topology=topology):
                new = sha(browser_analysis, sequence, topology)
                with former_code():
                    old = sha(browser_analysis, sequence, topology)
                self.assertEqual(old, new)


if __name__ == "__main__":
    unittest.main()
