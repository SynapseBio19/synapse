# SPDX-License-Identifier: AGPL-3.0-or-later
"""Bridge between the browser worker and the Synapse engine (runs in Pyodide)."""

from . import session  # noqa: F401 - registers the session functions
from . import modules_sequence  # noqa: F401 - registers the Sequence tab functions
from . import modules_rna  # noqa: F401 - registers the RNA module functions
from . import modules_protein  # noqa: F401 - registers the Protein module functions
from . import modules_restriction  # noqa: F401 - registers the Restriction & cloning functions
from . import modules_primer  # noqa: F401 - registers the Primer functions
from . import modules_mutation  # noqa: F401 - registers the Mutation functions
from . import modules_variant  # noqa: F401 - registers the Variants functions
from . import modules_crispr  # noqa: F401 - registers the CRISPR (Limited) functions
from . import modules_report  # noqa: F401 - registers the Reports functions
from . import modules_literature  # noqa: F401 - registers the Literature functions (the network worker's search)
from . import modules_blast  # noqa: F401 - registers the BLAST functions (submit, status, collect, views)
from . import digests  # noqa: F401 - registers result_digest (browser identity test)
from .dispatch import handle, register
from .views import result_view

__all__ = ["handle", "register", "result_view"]
