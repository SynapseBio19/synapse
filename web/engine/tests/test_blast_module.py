# SPDX-License-Identifier: AGPL-3.0-or-later
"""The BLAST bridge: submit, status, collect, jobs, views and exports, over the recorded NCBI answers (never live).

The recordings and the stand-in `open_request` are Task 3's (`tests/recorded_open_request.py`). Expected values come
from the engine run natively over the same recordings (`NCBIBlastClient.resume`, `core.api.export_blast`, the
engine's tables and phrases). `time.sleep` is replaced by a function that fails the test: the bridge must never wait.
"""

import hashlib
import json
import unittest
from dataclasses import asdict
from unittest import mock

from analyses import blast as B
from analyses._blast import info
from analyses._blast.ncbi import STATUS_RETRIES, status_ended_message
from core import api
from core.report import to_jsonable
from synapse_bridge import modules_blast, net_transport
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import REGISTRY
from tests.recorded_open_request import load_recording, serve_recorded
from tests.test_report_module import read_text
from tests.test_restriction_module import call, error_of, load

RELAY = "https://relay.example.test/Blast.cgi"
ENDPOINTS = {B.NCBI_BLAST_URL: RELAY}
RECORDING = load_recording()["blast"]
RID = RECORDING["rid"]
SEQUENCE = RECORDING["query"]
FASTA = f">lacZ_fragment\n{SEQUENCE}\n"
PARAMETERS = {"evalue": 10.0, "max_target_seqs": 5}
CALLS = (
    "blast_options", "blast_query", "blast_submit", "blast_status", "blast_collect", "blast_resume_rid", "blast_jobs",
    "blast_job_update", "blast_job_remove", "blast_hit", "blast_taxonomy", "blast_compare", "blast_export",
    "blast_self_test",
)
VOLATILE = ("completed_at_utc",)


def no_sleep(seconds):
    raise AssertionError(f"The bridge slept for {seconds} seconds: all waiting belongs to the page.")


def submit(**args):
    args.setdefault("source", {"record": 0})
    args.setdefault("program", RECORDING["program"])
    args.setdefault("database", RECORDING["database"])
    args.setdefault("parameters", PARAMETERS)
    args.setdefault("consent", True)
    return call("blast_submit", **args)


def expected_run(waiting_polls=0, query=None, parameters=None, submitted_at="2026-12-01T10:00:00+00:00"):
    """The engine's own `resume` over the same recordings (what `blast_collect` must equal)."""
    net_transport.install_transport(serve_recorded("blast", waiting_polls=waiting_polls), ENDPOINTS)
    return B.NCBIBlastClient(min_request_interval=0).resume(RID, query=query, parameters=parameters,
                                                            submitted_at=submitted_at, max_wait=0)


def without_volatile(data):
    data = json.loads(json.dumps(data))
    for key in VOLATILE:
        data["metadata"].pop(key, None)
    return data


def all_items(view, field, key=None):
    """The items of a list field of a result, read as the page reads them (`first`, then `page`)."""
    holder = view["data"][key or field]
    items = list(holder["first"])
    while len(items) < holder["total"]:
        window = call("page", result_id=view["result_id"], field=field, offset=len(items), limit=500)
        items += window["items"]
    return items


def expected_shown_hit(hit):
    """The engine's `hit_to_dict` and the E-values as the terminal prints them (`_evalue_text`: `:.3g`, `n/a`)."""
    data = to_jsonable(B.hit_to_dict(hit))
    data["best_evalue_text"] = B._evalue_text(hit.best_evalue)
    # The terminal's formats, written out here independently of the engine's functions.
    data["best_identity_text"] = f"{hit.best_identity_percent:.2f}%"
    data["best_coverage_text"] = f"{hit.best_coverage_percent:.2f}%"
    data["best_bit_score_text"] = f"{hit.best_bit_score:.2f}"
    for shown, hsp in zip(data["hsps"], hit.hsps):
        shown["evalue_text"] = B._evalue_text(hsp.evalue)
        shown["line"] = (f"HSP {hsp.number}: identity={hsp.identity_percent:.2f}% | coverage={hsp.query_coverage:.2f}% | "
                         f"E-value={hsp.evalue:.3g} | bit score={hsp.bit_score:.2f}")
    return data


def expected_shown_evidence(profile):
    return to_jsonable(asdict(profile)) | {"evalue_text": B._evalue_text(profile.evalue),
                                          "evidence_score_text": f"{profile.evidence_score:.2f}/100"}


class BlastCase(unittest.TestCase):
    endpoints = ENDPOINTS

    def setUp(self):
        session_module.reset()
        load("lacz.fasta", FASTA)
        call("select_record", index=0)
        self.open_request = serve_recorded("blast", waiting_polls=1)
        net_transport.install_transport(self.open_request, self.endpoints)
        for target in ("time.sleep",):
            patcher = mock.patch(target, no_sleep)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.addCleanup(net_transport.uninstall_transport)


class RegistryAndOptionsTest(BlastCase):
    def test_registered(self):
        for name in CALLS:
            self.assertIn(name, REGISTRY)

    def test_options_are_the_engines_tables_and_phrases(self):
        options = call("blast_options")
        self.assertEqual([item["name"] for item in options["programs"]], list(B.PROGRAMS))
        for item in options["programs"]:
            self.assertEqual({key: item[key] for key in B.PROGRAMS[item["name"]]}, B.PROGRAMS[item["name"]])
        self.assertEqual([item["name"] for item in options["remote_databases"]], list(B.DATABASES))
        defaults = B.BlastParameters()
        self.assertEqual(options["defaults"], {"evalue": defaults.evalue, "max_target_seqs": defaults.max_target_seqs,
                                               "word_size": defaults.word_size})
        self.assertEqual(options["status_retries"], STATUS_RETRIES)
        self.assertEqual(options["poll_interval"], B.NCBI_MIN_POLL_INTERVAL_SECONDS)
        texts = options["texts"]
        self.assertEqual(texts["privacy_notice"], info.REMOTE_PRIVACY_NOTICE)
        self.assertEqual(texts["resume_question"], info.RESUME_QUESTION)
        self.assertEqual(texts["limitation"], info.BLAST_LIMITATION)
        self.assertEqual(texts["compare_needs_second_run"], info.COMPARE_NEEDS_SECOND_RUN)
        self.assertEqual(texts["no_relay"], "NCBI BLAST is not available in this web app yet: no relay is configured.")

    def test_the_consent_texts_are_the_plans(self):
        self.assertEqual(
            info.REMOTE_PRIVACY_NOTICE,
            "The query sequence will be sent to NCBI (blast.ncbi.nlm.nih.gov) and processed on NCBI servers. Do not "
            "submit confidential or unpublished sequences unless this is acceptable.")
        self.assertEqual(info.RESUME_QUESTION.format(rid="X1"), "Contact NCBI for request X1?")

    def test_relay_configured_follows_the_installed_transport(self):
        self.assertTrue(call("blast_options")["relay_configured"])
        net_transport.install_transport(self.open_request, {})
        self.assertFalse(call("blast_options")["relay_configured"])

    def test_query_info_and_compatible_programs(self):
        info_ = call("blast_query", source={"record": 0})
        self.assertEqual(info_["name"], "lacZ_fragment")
        self.assertEqual(info_["sequence_type"], "DNA")
        self.assertEqual(info_["length"], len(SEQUENCE))
        self.assertEqual(info_["sha256"], hashlib.sha256(SEQUENCE.encode("utf-8")).hexdigest())
        self.assertEqual(info_["compatible_programs"], B.programs_for_query_type("DNA"))

    def test_bad_sources_are_input_errors(self):
        for source in ({"record": 5}, {"record": True}, {"selected_orf": True}, {}, {"record": 0, "selected_orf": True},
                       "record"):
            with self.subTest(source=source):
                self.assertEqual(error_of("blast_query", source=source)["kind"], "input")


class SubmitTest(BlastCase):
    def test_submit_returns_the_recorded_rid_and_keeps_a_job(self):
        reply = submit()
        self.assertEqual(reply["rid"], RID)
        self.assertEqual(reply["rtoe"], 67)
        self.assertEqual(reply["query_name"], "lacZ_fragment")
        self.assertEqual(reply["query_sha256"], hashlib.sha256(SEQUENCE.encode("utf-8")).hexdigest())
        self.assertRegex(reply["submitted_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d")
        self.assertEqual(set(reply), {"rid", "rtoe", "submitted_at", "query_name", "query_sha256"})
        self.assertEqual(self.open_request.count("Put"), 1)
        method, url, fields = self.open_request.calls[0]
        self.assertEqual((method, url), ("POST", RELAY))
        self.assertEqual(fields["PROGRAM"], RECORDING["program"])
        self.assertEqual(fields["DATABASE"], RECORDING["database"])
        self.assertEqual(fields["HITLIST_SIZE"], "5")
        self.assertIn(SEQUENCE, fields["QUERY"])
        jobs = call("session_state")["blast_jobs"]
        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0]["rid"], RID)
        self.assertEqual(jobs[0]["state"], "WAITING")
        self.assertEqual(jobs[0]["submitted_at"], reply["submitted_at"])

    def test_without_consent_nothing_is_sent(self):
        for consent in (False, None, "yes", 1):
            with self.subTest(consent=consent):
                error = error_of("blast_submit", source={"record": 0}, program="blastn", database="refseq_genomic",
                                 parameters=PARAMETERS, consent=consent)
                self.assertEqual(error["kind"], "input")
                self.assertIn(info.REMOTE_PRIVACY_NOTICE, error["message"])
        self.assertEqual(self.open_request.calls, [])
        self.assertEqual(call("blast_jobs"), [])

    def test_without_a_relay_it_refuses_in_the_exact_words(self):
        net_transport.install_transport(self.open_request, {})
        error = error_of("blast_submit", source={"record": 0}, program="blastn", database="refseq_genomic",
                         parameters=PARAMETERS, consent=True)
        self.assertEqual(error, {"kind": "input", "message":
                                 "NCBI BLAST is not available in this web app yet: no relay is configured."})
        self.assertEqual(self.open_request.calls, [])

    def test_the_engines_validation_comes_first(self):
        cases = [
            dict(program="blastp"),  # a protein program for a DNA query
            dict(program="blastn", database="nr"),  # a protein database for blastn
            dict(program="nope"),
            dict(parameters={"evalue": 0}),
            dict(parameters={"evalue": "10"}),
            dict(parameters={"max_target_seqs": 0}),
            dict(parameters={"word_size": 0}),
            dict(parameters={"gap_open": 1}),
        ]
        for case in cases:
            with self.subTest(case=case):
                self.assertEqual(error_of("blast_submit", **{
                    "source": {"record": 0}, "program": "blastn", "database": "refseq_genomic",
                    "parameters": PARAMETERS, "consent": True, **case})["kind"], "input")
        self.assertEqual(self.open_request.calls, [])

    def test_a_relay_429_gives_retry_after_and_no_job(self):
        def busy(method, url, headers, body, timeout):
            return 429, {"Retry-After": "17"}, b"Too many requests"

        net_transport.install_transport(busy, ENDPOINTS)
        self.assertEqual(submit(), {"retry_after": 17})
        self.assertEqual(call("blast_jobs"), [])

    def test_retry_after_is_rounded_up_and_defaults_to_a_minute(self):
        for header, expected in (("2.5", 3), ("0", 1), ("soon", 60), (None, 60)):
            with self.subTest(header=header):
                def busy(method, url, headers, body, timeout, header=header):
                    return 429, ({} if header is None else {"Retry-After": header}), b""

                net_transport.install_transport(busy, ENDPOINTS)
                self.assertEqual(submit(), {"retry_after": expected})

    def test_another_http_error_is_an_input_error_with_the_engines_text(self):
        def broken(method, url, headers, body, timeout):
            return 400, {}, b"Bad request"

        net_transport.install_transport(broken, ENDPOINTS)
        error = error_of("blast_submit", source={"record": 0}, program="blastn", database="refseq_genomic",
                         parameters=PARAMETERS, consent=True)
        self.assertEqual(error["kind"], "input")
        self.assertIn("NCBI BLAST HTTP error 400", error["message"])

    def test_the_selected_orf_is_a_source(self):
        call("run_orfs", min_length=30)
        key = call("page", result_id=session_module.session.orf_run, field="orfs", offset=0, limit=1)["items"][0]["key"]
        call("select_orf", key=key)
        query = call("blast_query", source={"selected_orf": True})
        self.assertEqual(query["source"], "Selected ORF")
        reply = submit(source={"selected_orf": True})
        self.assertEqual(reply["query_sha256"], query["sha256"])
        self.assertEqual(call("blast_jobs")[0]["source"], {"selected_orf": True})


def know(*rids):
    """Register request IDs as the session's own (resumed with consent), so status and collect may send them."""
    for rid in rids:
        call("blast_resume_rid", rid=rid, consent=True)


class UnknownRidTest(BlastCase):
    def test_status_and_collect_send_nothing_for_a_request_id_the_session_does_not_know(self):
        for fn in ("blast_status", "blast_collect"):
            with self.subTest(fn=fn):
                error = error_of(fn, rid=RID)
                self.assertEqual(error["kind"], "input")
                self.assertIn("Nothing was sent", error["message"])
        self.assertEqual(self.open_request.calls, [])

    def test_a_restored_job_is_known(self):
        submit()
        call("restore", state=call("session_state"))
        self.assertEqual(call("blast_status", rid=RID), {"status": "WAITING"})

    def test_a_removed_job_is_forgotten(self):
        know(RID)
        call("blast_job_remove", rid=RID)
        self.assertEqual(error_of("blast_status", rid=RID)["kind"], "input")


class StatusTest(BlastCase):
    def setUp(self):
        super().setUp()
        know(RID, "EXPIRED123")

    def test_waiting_then_ready_one_request_each(self):
        self.assertEqual(call("blast_status", rid=RID), {"status": "WAITING"})
        self.assertEqual(call("blast_status", rid=RID), {"status": "READY"})
        self.assertEqual(self.open_request.status_calls, 2)

    def test_an_unknown_rid_carries_the_engines_sentence(self):
        reply = call("blast_status", rid="EXPIRED123")
        self.assertEqual(reply, {"status": "UNKNOWN", "message": status_ended_message("EXPIRED123", "UNKNOWN")})
        self.assertIn("older RID may simply have expired", reply["message"])

    def test_failed_carries_the_sentence_too(self):
        def failed(method, url, headers, body, timeout):
            return 200, {}, b"\n\tStatus=FAILED\n"

        net_transport.install_transport(failed, ENDPOINTS)
        self.assertEqual(call("blast_status", rid=RID), {"status": "FAILED", "message": status_ended_message(RID, "FAILED")})

    def test_a_429_gives_retry_after(self):
        def busy(method, url, headers, body, timeout):
            return 429, {"Retry-After": "42"}, b""

        net_transport.install_transport(busy, ENDPOINTS)
        self.assertEqual(call("blast_status", rid=RID), {"retry_after": 42})

    def test_connection_errors_and_5xx_are_transient(self):
        def down(method, url, headers, body, timeout):
            return 503, {}, b"Unavailable"

        net_transport.install_transport(down, ENDPOINTS)
        reply = call("blast_status", rid=RID)
        self.assertEqual(set(reply), {"transient_error"})
        self.assertIn("503", reply["transient_error"])

        def timeout(method, url, headers, body, seconds):
            raise TimeoutError("timed out")

        net_transport.install_transport(timeout, ENDPOINTS)
        self.assertEqual(set(call("blast_status", rid=RID)), {"transient_error"})

    def test_another_http_error_is_an_input_error(self):
        def broken(method, url, headers, body, timeout):
            return 400, {}, b"Bad"

        net_transport.install_transport(broken, ENDPOINTS)
        self.assertEqual(error_of("blast_status", rid=RID)["kind"], "input")

    def test_no_relay_and_bad_rids_are_refused_without_a_request(self):
        for bad in ("", "  ", "a b", "x&CMD=Delete", 5):
            with self.subTest(rid=bad):
                self.assertEqual(error_of("blast_status", rid=bad)["kind"], "input")
        net_transport.install_transport(self.open_request, {})
        self.assertEqual(error_of("blast_status", rid=RID)["message"], modules_blast.NO_RELAY)
        self.assertEqual(self.open_request.calls, [])
        self.assertEqual(STATUS_RETRIES, call("blast_options")["status_retries"])


class CollectTest(BlastCase):
    def setUp(self):
        super().setUp()
        self.open_request = serve_recorded("blast", waiting_polls=0)
        net_transport.install_transport(self.open_request, ENDPOINTS)
        know(RID, "EXPIRED123", "OTHER")

    def test_a_transient_error_on_collect_is_reported_for_a_retry(self):
        def down(method, url, headers, body, timeout):
            return 503, {}, b"Unavailable"

        net_transport.install_transport(down, ENDPOINTS)
        reply = call("blast_collect", rid=RID)
        self.assertEqual(set(reply), {"transient_error"})
        self.assertIn("503", reply["transient_error"])

    def test_collect_equals_the_engines_resume_over_the_same_recordings(self):
        submitted = submit()
        view = call("blast_collect", rid=RID)
        query = B.build_query(SEQUENCE, name="lacZ_fragment", sequence_type="DNA", source="Selected Synapse Sequence")
        parameters = B.BlastParameters(program="blastn", database="refseq_genomic", max_target_seqs=5).normalized()
        expected = expected_run(query=query, parameters=parameters, submitted_at=submitted["submitted_at"])
        data = without_volatile(view["data"])
        summary = data.pop("summary")
        self.assertEqual(summary, {"hit_count": expected.hit_count, "significant_hit_count": expected.significant_hit_count})
        data.pop("ranked_hits")
        data.pop("evidence_profile")
        data["hits"] = all_items(view, "hits")
        self.assertEqual(data, without_volatile(to_jsonable(expected)))
        self.assertEqual(view["module"], "blast")
        self.assertEqual(view["parameters"], to_jsonable(asdict(expected.metadata)) | {"completed_at_utc": view["parameters"]["completed_at_utc"]})
        self.assertEqual(view["limitations"], [info.BLAST_LIMITATION])
        self.assertGreaterEqual(len(view["data"]["hits"]["first"]), 1)

    def test_the_ranked_hits_and_the_evidence_profile_are_the_engines(self):
        submit()
        view = call("blast_collect", rid=RID)
        run = session_module.session.results[view["result_id"]].data
        self.assertEqual(all_items(view, "ranked_hits"), [expected_shown_hit(h) for h in B.rank_hits(run.hits)])
        self.assertEqual(all_items(view, "evidence_profile"), to_jsonable([
            expected_shown_evidence(p) for p in B.build_evidence_profile(run)]))

    def test_the_run_is_stored_like_the_terminals_store_blast_run(self):
        from core.pipeline import create_pipeline
        from synapse_gen.app import store_blast_run

        submit()
        view = call("blast_collect", rid=RID)
        stored = session_module.session.pipeline.latest("blast")
        run = session_module.session.results[view["result_id"]].data
        reference = create_pipeline("ACGT", "x", 0, "linear")
        store_blast_run(reference, run)
        terminal = reference.latest("blast")
        self.assertEqual(stored.parameters, terminal.parameters)
        self.assertEqual(stored.limitations, terminal.limitations)
        self.assertIs(stored.data, run)
        self.assertEqual(len(session_module.session.pipeline.results["blast"]), 1)

    def test_collect_marks_the_job_done(self):
        submit()
        call("blast_collect", rid=RID)
        self.assertEqual({job["rid"]: job["state"] for job in call("blast_jobs")}[RID], "DONE")

    def test_after_a_reload_the_job_gives_the_query_back(self):
        submit()
        state = call("session_state")
        call("restore", state=state)
        self.assertEqual(modules_blast._submitted, {})
        job = next(item for item in state["blast_jobs"] if item["rid"] == RID)
        view = call("blast_collect", rid=RID, job=job)
        self.assertEqual(view["data"]["query"]["sequence"], SEQUENCE)
        self.assertEqual(view["data"]["query"]["name"], "lacZ_fragment")
        self.assertEqual(view["data"]["metadata"]["submitted_at_utc"], job["submitted_at"])
        self.assertEqual(view["data"]["metadata"]["warnings"], [])

    def test_a_changed_query_is_not_trusted(self):
        submit()
        job = dict(call("blast_jobs")[0], query_sha256="0" * 64)
        modules_blast._submitted.clear()
        view = call("blast_collect", rid=RID, job=job)
        self.assertEqual(view["data"]["query"], to_jsonable(expected_run(submitted_at=None).query))  # from the XML
        self.assertEqual(view["data"]["query"]["sequence"], "")

    def test_by_rid_only_the_engine_reads_the_query_from_the_xml(self):
        call("blast_resume_rid", rid=RID, consent=True)
        view = call("blast_collect", rid=RID)
        expected = expected_run(submitted_at=None)
        self.assertEqual(view["data"]["query"], to_jsonable(expected.query))
        self.assertEqual(view["data"]["metadata"]["warnings"], expected.metadata.warnings)
        self.assertTrue(any("resumed from its request ID" in w for w in view["data"]["metadata"]["warnings"]))

    def test_collect_before_ready_does_not_wait(self):
        net_transport.install_transport(serve_recorded("blast", waiting_polls=5), ENDPOINTS)
        error = error_of("blast_collect", rid=RID)  # the engine's own limit, with no sleep (no_sleep would fail)
        self.assertEqual(error["kind"], "input")
        self.assertIn("exceeded the maximum wait time", error["message"])

    def test_an_expired_rid_gives_the_engines_sentence(self):
        error = error_of("blast_collect", rid="EXPIRED123")
        self.assertEqual(error, {"kind": "input", "message": status_ended_message("EXPIRED123", "UNKNOWN")})

    def test_a_relay_429_on_collect_gives_retry_after(self):
        def busy(method, url, headers, body, timeout):
            return 429, {"Retry-After": "30"}, b""

        net_transport.install_transport(busy, ENDPOINTS)
        self.assertEqual(call("blast_collect", rid=RID), {"retry_after": 30})

    def test_a_search_for_another_record_is_not_stored_in_the_selected_pipeline(self):
        load("other.fasta", ">other\nATGAAATTTGGGCCCATGAAATTTGGGCCC\n")
        submit(source={"record": 1}, parameters=PARAMETERS)
        call("blast_collect", rid=RID)
        self.assertNotIn("blast", session_module.session.pipeline.results)
        self.assertEqual(len(session_module.session.results), 1)

    def test_a_second_run_is_compared_with_the_first(self):
        submit()
        first = call("blast_collect", rid=RID)
        first_run = session_module.session.results[first["result_id"]].data
        self.assertEqual(call("blast_compare", result_id=first["result_id"]), {"available": False})
        other = B.parse_blast_xml(B.SAMPLE_XML, query=B.build_query(SEQUENCE, name="again", sequence_type="DNA"),
                                  rid="OTHER", parameters=B.BlastParameters(), submitted_at="2026-12-01T10:00:00+00:00",
                                  completed_at="2026-12-01T10:05:00+00:00")
        with mock.patch.object(B.NCBIBlastClient, "resume", lambda self, rid, **kw: other):
            second = call("blast_collect", rid="OTHER")
        comparison = B.compare_blast_runs(first_run, other)
        differences = [{"accession": a, "identity": f"{comparison.identity_differences[a]:.4f}",
                        "coverage": f"{comparison.coverage_differences[a]:.4f}"} for a in comparison.common_accessions]
        self.assertEqual(call("blast_compare", result_id=second["result_id"]),
                         {"available": True, **to_jsonable(comparison), "differences": differences})

    def test_collecting_the_same_search_again_is_not_a_second_run(self):
        submit()
        call("blast_collect", rid=RID)
        net_transport.install_transport(serve_recorded("blast", waiting_polls=0), ENDPOINTS)
        again = call("blast_collect", rid=RID)
        self.assertEqual(call("blast_compare", result_id=again["result_id"]), {"available": False})


class ViewsTest(BlastCase):
    def setUp(self):
        super().setUp()
        net_transport.install_transport(serve_recorded("blast", waiting_polls=0), ENDPOINTS)
        submit()
        self.view = call("blast_collect", rid=RID)
        self.run = session_module.session.results[self.view["result_id"]].data

    def test_hit_detail_is_the_engines(self):
        detail = call("blast_hit", result_id=self.view["result_id"], rank=1)
        hit = B.rank_hits(self.run.hits)[0]
        self.assertEqual(detail["hit"], expected_shown_hit(hit))
        evidence = B.build_evidence_profile(self.run)[0]
        self.assertEqual(detail["evidence"], expected_shown_evidence(evidence))
        self.assertEqual(detail["alignments"], [{"number": h.number, "text": B.alignment_text(hit, hsp_number=h.number)}
                                                for h in hit.hsps])
        self.assertEqual(detail["taxonomy_source"], B.taxonomy_source(hit))
        self.assertEqual(detail["best_hsp_number"], hit.best_hsp.number)

    def test_hit_numbers_outside_the_list_are_input_errors(self):
        for rank in (0, -1, 999, True, "1"):
            with self.subTest(rank=rank):
                self.assertEqual(error_of("blast_hit", result_id=self.view["result_id"], rank=rank)["kind"], "input")
        self.assertEqual(error_of("blast_hit", result_id="nope-1", rank=1)["kind"], "input")

    def test_taxonomy_is_the_engines_overview(self):
        reply = call("blast_taxonomy", result_id=self.view["result_id"])
        overview = B.taxonomy_overview(self.run.hits)
        self.assertEqual(reply["hits_analyzed"], overview.hits_analyzed)
        self.assertEqual(reply["identified"], overview.identified)
        self.assertEqual(reply["unknown"], overview.unknown)
        self.assertEqual(reply["inferred"], overview.inferred)
        self.assertEqual([(g["name"], g["hits"]) for g in reply["groups"]], list(overview.groups.items()))

    def test_exports_equal_the_engines_text_and_are_windowed(self):
        for fmt in ("json", "csv", "txt"):
            with self.subTest(fmt=fmt):
                reply = call("blast_export", result_id=self.view["result_id"], fmt=fmt)
                self.assertRegex(reply["filename"], rf"^synapse_blast_\d{{8}}_\d{{6}}\.{fmt}$")
                self.assertEqual(read_text(reply), api.export_blast(self.run, fmt))

    def test_an_unknown_export_format_is_refused(self):
        self.assertEqual(error_of("blast_export", result_id=self.view["result_id"], fmt="xml")["kind"], "input")
        self.assertEqual(error_of("blast_export", result_id=self.view["result_id"], fmt="CSV")["kind"], "input")

    def test_self_test_lists_the_engines_checks(self):
        reply = call("blast_self_test")
        expected = B.run_self_test_checks()
        self.assertEqual([t["name"] for t in reply["tests"]], [r.name for r in expected])
        self.assertEqual(reply["total"], len(expected))
        self.assertEqual(reply["passed"], sum(r.passed for r in expected))
        self.assertEqual(reply["passed"], reply["total"])


class ResumeByRidTest(BlastCase):
    def test_resume_needs_consent_and_a_relay_and_sends_nothing(self):
        self.assertEqual(error_of("blast_resume_rid", rid=RID)["kind"], "input")
        self.assertEqual(error_of("blast_resume_rid", rid=RID, consent=False)["kind"], "input")
        net_transport.install_transport(self.open_request, {})
        self.assertEqual(error_of("blast_resume_rid", rid=RID, consent=True)["message"], modules_blast.NO_RELAY)
        net_transport.install_transport(self.open_request, ENDPOINTS)
        self.assertEqual(error_of("blast_resume_rid", rid="a b", consent=True)["kind"], "input")
        job = call("blast_resume_rid", rid=RID, consent=True)
        self.assertEqual((job["rid"], job["state"]), (RID, "WAITING"))
        self.assertEqual(self.open_request.calls, [])
        self.assertEqual(call("blast_jobs")[0]["rid"], RID)


class JobsTest(BlastCase):
    def test_update_and_remove(self):
        submit()
        job = call("blast_job_update", rid=RID, state="WAITING", next_check_at=1_700_000_000_000)
        self.assertEqual(job["next_check_at"], 1_700_000_000_000)
        job = call("blast_job_update", rid=RID, state="ERROR", message="NCBI said no.")
        self.assertEqual((job["state"], job["message"], job["next_check_at"]), ("ERROR", "NCBI said no.", None))
        self.assertEqual(call("session_state")["blast_jobs"][0]["state"], "ERROR")
        self.assertEqual(error_of("blast_job_update", rid=RID, state="DANCING")["kind"], "input")
        self.assertEqual(error_of("blast_job_update", rid="NOPE", state="DONE")["kind"], "input")
        call("blast_job_remove", rid=RID)
        self.assertEqual(call("blast_jobs"), [])

    def test_restore_keeps_the_jobs_and_drops_damaged_ones(self):
        submit()
        call("blast_job_update", rid=RID, state="WAITING", next_check_at=5)
        state = call("session_state")
        self.assertEqual(json.loads(json.dumps(state))["blast_jobs"], state["blast_jobs"])
        restored = call("restore", state=state)
        self.assertEqual(restored["warnings"], [])
        self.assertEqual(call("session_state")["blast_jobs"], state["blast_jobs"])
        damaged = dict(state, blast_jobs=[state["blast_jobs"][0], {"rid": "x y", "state": "WAITING"}, 5, {"rid": "OK1", "state": "NOPE"}])
        restored = call("restore", state=damaged)
        self.assertEqual(len(call("blast_jobs")), 1)
        self.assertEqual(len(restored["warnings"]), 3)
        restored = call("restore", state={k: v for k, v in state.items() if k != "blast_jobs"})
        self.assertEqual(call("blast_jobs"), [])
        self.assertEqual(restored["warnings"], [])
        restored = call("restore", state=dict(state, blast_jobs="nope"))
        self.assertEqual(len(restored["warnings"]), 1)

    def test_a_reset_forgets_jobs(self):
        submit()
        session_module.reset()
        self.assertEqual(call("blast_jobs"), [])
        self.assertEqual(modules_blast._submitted, {})


if __name__ == "__main__":
    unittest.main()
