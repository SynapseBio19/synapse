# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Primer module: the terminal's primer design, design around a restriction site and single-primer analysis.

The bridge calls `core.api` (`design_primers`, `design_primers_for_restriction_site`, `analyze_primer`), which wrap the
same engine calls the terminal makes, and adds only what the terminal's views print besides the engine's data (the
effective salt, the salt model's citation and the nearest-neighbor reference printed beside the conditions). Settings
are plain dicts validated against the engine's own configuration fields; their defaults are read from the engine.
Lists and texts that grow with the design stay in the worker: the view carries `{"total", "first"}` and the page reads
the rest through `page` / `text_window` (inventory: docs/superpowers/plans/2026-11-30-web-02-inventory.md, section
Primer).

Positions: `target_start` / `target_end` are the user's 1-based inclusive positions, as the terminal asks them
(`analyses.primer.target_interval` converts them to the engine's 0-based half-open interval); `site_start` is the
engine's own 0-based start of a site, as `primer_sites` returns it. Every position in a view is the engine's (0-based).
"""

from __future__ import annotations

import dataclasses
import inspect
from typing import Any, Optional

from analyses import primer as P
from core import api
from core.report import to_jsonable

from . import session as _session
from .dispatch import register
from .modules_rna import _replace, _first
from .views import result_view

# The Tm models of the terminal's menu (ui/primer_menu.py `_primer_ui_select_tm_model`), as the engine names them.
TM_METHODS = ("nearest_neighbor", "wallace", "salt_adjusted")
# The terminal's default for "Bases searched on each side": the engine function's own.
FLANK_DEFAULT = inspect.signature(api.design_primers_for_restriction_site).parameters["flank"].default

# What the view reshapes into {"total", "first"} ("*" stands for every item of a list). The amplicon text of a pair is
# as long as the amplicon (up to the configured maximum); a nested path comes before the list that holds it.
DESIGN_PATHS = ("ranked_pairs.*.pair.amplicon_sequence", "ranked_pairs")
SITE_PATHS = (
    "report.ranked_pairs.*.pair.amplicon_sequence", "report.ranked_pairs",
    "amplicon_digests.*.fragment_lengths", "amplicon_digests",
)

# The most pairs one call of `primer_binding_sites` draws (the design keeps 10 by default).
MAX_BINDING_PAIRS = 100

_NESTED = {"thermodynamics": P.ThermodynamicConfig, "primer": P.PrimerDesignConfig}


def _scalar_defaults(cls: type) -> dict[str, Any]:
    """The engine's defaults of the fields of `cls` that hold a number, text or flag."""
    return {f.name: f.default for f in dataclasses.fields(cls) if f.default is not dataclasses.MISSING}


def _typed(value: Any, default: Any, path: str) -> Any:
    """`value` as the type of the engine's default for it, or the input error."""
    if isinstance(default, bool):
        if not isinstance(value, bool):
            raise ValueError(f"{path} must be true or false.")
        return value
    if isinstance(default, int):
        if not isinstance(value, int) or isinstance(value, bool):
            raise ValueError(f"{path} must be a whole number.")
        return value
    if isinstance(default, float):
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            raise ValueError(f"{path} must be a number.")
        return float(value)
    if not isinstance(value, str):
        raise ValueError(f"{path} must be text.")
    return value


def _settings(cls: type, values: Any, path: str = "") -> dict[str, Any]:
    """The keyword arguments of `cls` from a dict of settings; a key that is not a field of `cls` is refused by name."""
    if values is None:
        return {}
    if not isinstance(values, dict):
        raise ValueError(f"{path} must be an object of settings." if path else "The settings must be an object.")
    defaults = _scalar_defaults(cls)
    kwargs: dict[str, Any] = {}
    for name, value in values.items():
        key = f"{path}.{name}" if path else str(name)
        if name in defaults:
            kwargs[name] = _typed(value, defaults[name], key)
        elif cls is P.ProfessionalPrimerConfig and name in _NESTED:
            kwargs[name] = _NESTED[name](**_settings(_NESTED[name], value, key))
        else:
            raise ValueError(f"Unknown primer setting: {key}.")
    return kwargs


def _thermodynamics(config: Any) -> P.ThermodynamicConfig:
    """The reaction conditions of a single-primer analysis (flat dict of `ThermodynamicConfig` fields)."""
    return P.ThermodynamicConfig(**_settings(P.ThermodynamicConfig, config))


def _professional_config(config: Any) -> P.ProfessionalPrimerConfig:
    """The design configuration: the fields of `ProfessionalPrimerConfig`, with `thermodynamics` and `primer` as
    dicts of the fields of `ThermodynamicConfig` and `PrimerDesignConfig`."""
    return P.ProfessionalPrimerConfig(**_settings(P.ProfessionalPrimerConfig, config))


def _whole(value: Any, message: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValueError(message)
    return value


def _notes(conditions: P.ThermodynamicConfig) -> dict:
    """What the terminal prints beside the conditions: the effective salt, the salt model's citation and the
    nearest-neighbor parameter set's reference."""
    return {
        "effective_salt_mM": P.calculate_effective_ionic_strength(
            sodium_mM=conditions.sodium_mM, magnesium_mM=conditions.magnesium_mM, dntp_mM=conditions.dntp_mM,
            salt_model=conditions.salt_model),
        "salt_model_note": P.salt_model_description(conditions.salt_model),
        "nn_reference": P.NN_PARAMETER_SETS[conditions.nn_parameter_set]["reference"],
    }


def _design_data(data: Any, paths: tuple[str, ...]) -> dict:
    """The design (a report, or a design around a site) as JSON, its growing lists and texts reshaped."""
    shown = to_jsonable(data)
    for path in paths:
        shown = _replace(shown, path.split("."), _first)
    report = getattr(data, "report", data)
    shown["thermodynamic_notes"] = _notes(report.thermodynamic_conditions)
    return shown


@register("primer_config_defaults")
def primer_config_defaults() -> dict:
    """Read-only: the engine's primer settings and their defaults, and the options a page offers."""
    professional = P.ProfessionalPrimerConfig()
    return {
        "thermodynamics": dataclasses.asdict(P.ThermodynamicConfig()),
        "primer": dataclasses.asdict(P.PrimerDesignConfig()),
        "design": {name: getattr(professional, name) for name in _scalar_defaults(P.ProfessionalPrimerConfig)},
        "flank": FLANK_DEFAULT,
        "tm_methods": list(TM_METHODS),
        "salt_models": [{"id": model, "note": P.salt_model_description(model)} for model in P.SALT_MODELS],
        "nn_parameter_sets": [{"id": name, "reference": entry["reference"]}
                              for name, entry in P.NN_PARAMETER_SETS.items()],
    }


@register("primer_sites")
def primer_sites(enzyme: str) -> dict:
    """The confirmed sites of one enzyme on the selected record, as the terminal lists them before it asks which
    site to design around (0-based `site_start`, half-open `site_end`; `top_cut` the cut boundary). The enzyme is
    named in any case; a name the database does not know and an enzyme without a site are input errors."""
    _session._require_record()
    name = P.resolve_enzyme_name(enzyme)
    choices = P.restriction_site_choices(_session.session.pipeline.context.sequence, name)
    if not choices:
        raise ValueError(f"{name} has no confirmed site in this sequence.")
    return {"enzyme": name, "sites": to_jsonable(choices)}


@register("run_primers")
def run_primers(target_start: Optional[int] = None, target_end: Optional[int] = None, config: Any = None) -> dict:
    """Design Primers on the selected record: the target region as the terminal asks it (1-based, inclusive; empty =
    the complete sequence), the settings as a dict of `ProfessionalPrimerConfig` fields."""
    record = _session._require_record()
    first = 1 if target_start is None else _whole(target_start, "Positions must be whole numbers.")
    last = record.length if target_end is None else _whole(target_end, "Positions must be whole numbers.")
    start, end = P.target_interval(record.length, first, last)
    result = api.design_primers(record, start, end, config=_professional_config(config))
    _session._store(result)
    result_id = _session._keep_result("primer", result)
    return result_view(result, result_id, _design_data(result.data, DESIGN_PATHS))


@register("run_primers_site")
def run_primers_site(enzyme: str, site_start: int, flank: Optional[int] = FLANK_DEFAULT, config: Any = None) -> dict:
    """Design Primers Around a Restriction Site of the selected record: `site_start` is the 0-based start of one of
    the sites `primer_sites` lists, `flank` the bases searched on each side."""
    record = _session._require_record()
    name = P.resolve_enzyme_name(enzyme)
    start = _whole(site_start, "The site start must be a whole number.")
    size = FLANK_DEFAULT if flank is None else _whole(flank, "The flank must be a whole number of bases.")
    result = api.design_primers_for_restriction_site(
        record, name, start, flank=size, config=_professional_config(config))
    _session._store(result)
    result_id = _session._keep_result("primer_site", result)
    return result_view(result, result_id, _design_data(result.data, SITE_PATHS))


@register("analyze_primer")
def analyze_primer(sequence: str, config: Any = None) -> dict:
    """Single Primer Analysis of a primer typed in (no record needed); `config` is a dict of the reaction
    conditions (`ThermodynamicConfig` fields). Like the terminal, it never reaches the pipeline."""
    if not isinstance(sequence, str):
        raise ValueError("The primer must be text.")
    result = api.analyze_primer(sequence, config=_thermodynamics(config))
    result_id = _session._keep_result("primer_single", result)
    return result_view(result, result_id)


@register("primer_binding_sites")
def primer_binding_sites(result_id: str, top_n: int = 5) -> dict:
    """The binding sites of the top `top_n` pairs of a design (Design Primers or Around a Restriction Site) the
    session holds, as `core.api.binding_features` gives them: 1-based and inclusive on the record's sequence, each
    with its critical 3' end. The page draws them on a sequence strip; it computes none."""
    result = _session.session.results.get(result_id)
    if result is None:
        raise ValueError(f"No result with id {result_id}.")
    if result.module != "primer":
        raise ValueError("Binding sites belong to a primer pair design.")
    if not isinstance(top_n, int) or isinstance(top_n, bool) or not 1 <= top_n <= MAX_BINDING_PAIRS:
        raise ValueError(f"The number of pairs must be a whole number from 1 to {MAX_BINDING_PAIRS}.")
    return {"features": to_jsonable(api.binding_features("primer", result.data, top_n=top_n))}


# The store runs a module as `run_<module id>`.
register("run_primer")(run_primers)
register("run_primer_site")(run_primers_site)
register("run_primer_single")(analyze_primer)
