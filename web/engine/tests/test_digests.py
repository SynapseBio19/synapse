# SPDX-License-Identifier: AGPL-3.0-or-later
"""The result digest: the spike's method, on the exact AnalysisResult the engine returned."""

import copy
import hashlib
import unittest
from pathlib import Path

from core.report import canonical_json, to_jsonable
from synapse_bridge import session as session_module
from synapse_bridge.digests import digest_of
from synapse_bridge.dispatch import handle

ROOT = Path(__file__).resolve().parents[3]
PUC19 = ROOT / "data" / "examples" / "pUC19.fasta"


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    if "error" in reply:
        raise AssertionError(reply["error"])
    return reply["ok"]


class ResultDigestTests(unittest.TestCase):
    def setUp(self):
        session_module.reset()
        call("load_text", filename="pUC19.fasta", text=PUC19.read_text(encoding="utf-8"))
        call("select_record", index=0)

    def test_the_digest_is_sha256_of_the_canonical_json_without_the_run_fields(self):
        view = call("run_motif", pattern="GAATTC")
        result = session_module.session.results[view["result_id"]]
        payload = to_jsonable(result)
        del payload["created_at"], payload["python_version"]
        expected = hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()
        self.assertEqual(call("result_digest", result_id=view["result_id"]), expected)

    def test_the_run_fields_do_not_change_the_digest_but_the_science_does(self):
        view = call("run_motif", pattern="GAATTC")
        result = session_module.session.results[view["result_id"]]
        other = copy.copy(result)
        other.created_at, other.python_version = "1999-01-01T00:00:00+00:00", "0.0.0"
        self.assertEqual(digest_of(other), digest_of(result))
        changed = copy.copy(result)
        changed.parameters = {**result.parameters, "pattern": "GGATCC"}
        self.assertNotEqual(digest_of(changed), digest_of(result))

    def test_it_digests_the_whole_result_not_the_reshaped_view(self):
        view = call("run_rna")
        result = session_module.session.results[view["result_id"]]
        # The view carries only the first items of a long list; the digest covers the complete list.
        self.assertIn("first", view["data"]["gc_profile"])
        self.assertEqual(call("result_digest", result_id=view["result_id"]), digest_of(result))

    def test_an_unknown_result_id_is_an_input_error(self):
        reply = handle({"id": 1, "fn": "result_digest", "args": {"result_id": "motif-99"}})
        self.assertEqual(reply["error"]["kind"], "input")


if __name__ == "__main__":
    unittest.main()
