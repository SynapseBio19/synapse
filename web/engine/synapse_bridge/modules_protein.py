# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Protein module: the terminal's protein analysis of a protein record or of the selected ORF.

As in the terminal (`synapse_gen/app.py`): a protein record is analyzed as it is (`core.api.analyze_protein`); a DNA
or RNA record needs a selected ORF, translated with the ORF's own genetic code and its first codon read as the
initiator Met (`core.api.analyze_protein_from_cds`); without one the terminal's note (naming the web's ORFs entry)
is the input error. Lists and texts that grow with the protein stay in the worker: the view carries
`{"total", "first"}` and the page reads the rest through `page` / `text_window` (inventory: docs/superpowers/plans/2026-11-30-web-02-inventory.md, Protein).
"""

from __future__ import annotations

from analyses.protein import interpret_protein
from core import api
from core.alphabets import DNA, RNA
from data.amino_acids import AMINO_ACIDS

from . import session as _session
from .dispatch import register
from .modules_rna import _reshape
from .views import result_view

ORF_SOURCE = "Selected ORF"
RECORD_SOURCE = "Protein record"
# The terminal's three NOTE lines (synapse_gen/app.py show_protein_requires_orf), one per line: lines 1 and 3 word for
# word, line 2 names the web app's sidebar entry ("ORFs") instead of the terminal's "[2] ORF Analysis". The web view
# shows the same text (proteinFormat.ts NO_ORF_SELECTED, checked against this one by its unit test).
NO_ORF_SELECTED = ("No ORF has been selected.\n"
                   "Please run ORFs first and select an ORF.\n"
                   "Protein Analysis will not use the full DNA sequence as a fallback.")

# Lists that grow with the protein (codon records with its coding sequence).
PROTEIN_LISTS = ("translation.codon_records", "hydropathy", "flexibility", "hydrophobic_regions",
                 "transmembrane_domains", "quality.invalid_positions")
# Texts as long as the protein, or as its coding RNA.
PROTEIN_TEXTS = ("protein", "translation.rna", "translation.protein")


@register("run_protein")
def run_protein() -> dict:
    record = _session._require_record()
    pipeline = _session.session.pipeline
    selected_orf = None
    if record.alphabet in (DNA, RNA):
        orf = pipeline.context.selected_orf
        if orf is None:
            raise ValueError(NO_ORF_SELECTED)
        # The ORF's coding sequence is in the DNA alphabet (the pipeline's); its own genetic code and start status
        # decide the translation.
        result = api.analyze_protein_from_cds(orf, sequence_type="DNA")
        label = ORF_SOURCE
        selected_orf = _session._selected_orf_view(_session.session.selected_orf_key)
    else:
        # A protein record, or one whose type is not determined: the engine accepts it or refuses it in its words.
        result = api.analyze_protein(record)
        label = RECORD_SOURCE
    # As the terminal's protein menu sets it before it stores the result (ui/protein_menu.py): the status screen shows it.
    pipeline.context.protein_source = label
    _session._store(result)
    result_id = _session._keep_result("protein", result)
    data = _reshape(result.data, lists=PROTEIN_LISTS, proteins=PROTEIN_TEXTS)
    data["source_label"] = label
    data["selected_orf"] = selected_orf
    # The terminal's labels and summaries (moved out of ui/protein_menu.py), from the whole result.
    data["interpretation"] = interpret_protein(result.data)
    counts = result.data["composition"].get("counts") or {}
    data["amino_acids"] = {code: {key: AMINO_ACIDS[code][key] for key in ("three_letter", "name", "type")}
                           for code in counts}
    return result_view(result, result_id, data)
