# SPDX-License-Identifier: AGPL-3.0-or-later
import json
import unittest
from unittest import mock

from core import api
from core.alphabets import SequenceTypeError
from core.models import sha256_text
from synapse_bridge import dispatch, result_view
from synapse_bridge.dispatch import handle, register


class DispatchTests(unittest.TestCase):
    def setUp(self):
        saved = dict(dispatch.REGISTRY)
        self.addCleanup(lambda: (dispatch.REGISTRY.clear(), dispatch.REGISTRY.update(saved)))

    def test_unknown_function(self):
        reply = handle({"id": 1, "fn": "nope", "args": {}})
        self.assertEqual(reply["error"]["kind"], "input")
        self.assertEqual(reply["error"]["message"], "Unknown bridge function: nope")

    def test_success_passes_args(self):
        register("add")(lambda a, b: a + b)
        self.assertEqual(handle({"id": 3, "fn": "add", "args": {"a": 1, "b": 2}}), {"id": 3, "ok": 3})

    def test_value_error_is_input(self):
        @register("bad")
        def bad():
            raise ValueError("bad")

        self.assertEqual(
            handle({"id": 2, "fn": "bad", "args": {}}),
            {"id": 2, "error": {"kind": "input", "message": "bad"}},
        )

    def test_sequence_type_error_and_missing_file_are_input(self):
        @register("seq")
        def seq():
            raise SequenceTypeError("not DNA", None)

        @register("file")
        def file():
            raise FileNotFoundError("gone")

        self.assertEqual(handle({"id": 1, "fn": "seq", "args": {}})["error"]["kind"], "input")
        self.assertEqual(handle({"id": 1, "fn": "file", "args": {}})["error"]["kind"], "input")

    def test_reply_memory_error_is_the_too_large_input_error(self):
        # The reply is serialized inside the bridge: a MemoryError there is an input error, not a fatal worker restart.
        register("one")(lambda: 1)
        real = json.dumps
        calls = []

        def dumps(value, *args, **kwargs):
            calls.append(value)
            if len(calls) == 1:
                raise MemoryError
            return real(value, *args, **kwargs)

        request = json.dumps({"id": 7, "fn": "one", "args": {}})
        with mock.patch.object(dispatch.json, "dumps", side_effect=dumps):
            text = dispatch.handle_text(request)
        self.assertEqual(json.loads(text), {"id": 7, "error": {"kind": "input", "message": dispatch.TOO_LARGE}})

    def test_handle_text_round_trips_a_normal_reply(self):
        register("one")(lambda: 1)
        self.assertEqual(json.loads(dispatch.handle_text('{"id": 2, "fn": "one", "args": {}}')), {"id": 2, "ok": 1})

    def test_other_error_is_internal(self):
        @register("boom")
        def boom():
            raise RuntimeError("x")

        error = handle({"id": 4, "fn": "boom", "args": {}})["error"]
        self.assertEqual(error["kind"], "internal")
        self.assertIn("RuntimeError", error["message"])

    def test_unhashable_or_non_string_fn_is_input_error(self):
        for fn in (["x"], {"a": 1}, None, 5):
            reply = handle({"id": 9, "fn": fn, "args": {}})
            self.assertEqual(reply["error"]["kind"], "input")

    def test_duplicate_registration_raises(self):
        register("dup")(lambda: 1)
        with self.assertRaises(ValueError):
            register("dup")(lambda: 2)

    def test_result_view_is_json(self):
        seq = "ACGT" * 30
        view = result_view(api.sequence_overview(seq), "r1", None)
        json.dumps(view)
        self.assertEqual(view["input_sha256"], sha256_text(seq))
        self.assertEqual(view["result_id"], "r1")

    def test_result_view_data_override(self):
        result = api.sequence_overview("ACGT" * 30)
        self.assertEqual(result_view(result, "r", {"x": (1, 2)})["data"], {"x": [1, 2]})


if __name__ == "__main__":
    unittest.main()
