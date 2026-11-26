# SPDX-License-Identifier: AGPL-3.0-or-later
"""Bridge between the browser worker and the Synapse engine (runs in Pyodide)."""

from .dispatch import handle, register
from .views import result_view

__all__ = ["handle", "register", "result_view"]
