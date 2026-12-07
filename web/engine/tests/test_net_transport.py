# SPDX-License-Identifier: AGPL-3.0-or-later
"""The network transport: urlopen over a synchronous request function, tested natively with a fake one."""

import unittest
import urllib.error
import urllib.request
from unittest import mock
from urllib.parse import urlencode

from analyses._blast import ncbi as blast_ncbi
from analyses._blast.models import BlastAnalysisError, BlastParameters, BlastQuery
from analyses._literature import http as literature_http
from synapse_bridge import net_transport

RELAY = "https://relay.example.test/blast"
ENDPOINTS = {"https://blast.ncbi.nlm.nih.gov/Blast.cgi": RELAY}


class FakeOpen:
    """Records every call; replies come from a queue of (status, headers, body) or exceptions."""

    def __init__(self, *replies):
        self.replies = list(replies)
        self.calls = []

    def __call__(self, method, url, headers, body, timeout):
        self.calls.append((method, url, dict(headers), body, timeout))
        reply = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        if isinstance(reply, BaseException):
            raise reply
        return reply


def ok(body, headers=None):
    return 200, dict(headers or {"Content-Type": "text/plain; charset=utf-8"}), body


class TransportTestCase(unittest.TestCase):
    def tearDown(self):
        net_transport.uninstall_transport()

    def install(self, *replies, endpoints=None):
        fake = FakeOpen(*replies)
        net_transport.install_transport(fake, ENDPOINTS if endpoints is None else endpoints)
        return fake


class LiteratureThroughTransportTests(TransportTestCase):
    def test_request_text_returns_body_without_user_agent(self):
        fake = self.install(ok("héllo".encode("utf-8")))
        with mock.patch.object(literature_http, "_throttle"):
            text = literature_http._request_text("https://api.example.test/a?x=1")
        self.assertEqual(text, "héllo")
        method, url, headers, body, _timeout = fake.calls[0]
        self.assertEqual((method, url, body), ("GET", "https://api.example.test/a?x=1", None))
        self.assertNotIn("user-agent", {name.lower() for name in headers})
        self.assertEqual(headers.get("Accept"), "*/*")

    def test_429_with_retry_after_is_retried_by_the_engine_loop(self):
        fake = self.install((429, {"Retry-After": "2"}, b"slow down"), ok(b"fine"))
        waits = []
        with mock.patch.object(literature_http, "_throttle"), mock.patch("time.sleep", waits.append):
            text = literature_http._request_text("https://api.example.test/a")
        self.assertEqual(text, "fine")
        self.assertEqual(len(fake.calls), 2)
        self.assertEqual(waits, [2.0])


class BlastThroughTransportTests(TransportTestCase):
    def test_submit_posts_engine_form_body_to_the_relay(self):
        fake = self.install(ok(b"RID = ABC123\nRTOE = 7\n"))
        client = blast_ncbi.NCBIBlastClient(min_request_interval=0)
        query = BlastQuery(name="q", sequence="ACGT" * 10)
        parameters = BlastParameters()
        rid, rtoe, _response = client.submit(query, parameters)
        self.assertEqual((rid, rtoe), ("ABC123", 7.0))
        method, url, headers, body, _timeout = fake.calls[0]
        self.assertEqual((method, url), ("POST", RELAY))
        p = parameters.normalized()
        expected = urlencode(
            [
                ("CMD", "Put"),
                ("PROGRAM", p.program),
                ("DATABASE", p.database),
                ("QUERY", f">{query.name}\r\n{query.sequence}"),
                ("EXPECT", p.evalue),
                ("HITLIST_SIZE", p.max_target_seqs),
                ("TOOL", p.tool),
            ]
        ).encode("utf-8")
        self.assertEqual(body, expected)
        self.assertNotIn("user-agent", {name.lower() for name in headers})

    def test_get_keeps_the_query_string_on_the_relay_url(self):
        fake = self.install(ok(b"Status=READY"))
        blast_ncbi.NCBIBlastClient(min_request_interval=0).status("RID1")
        method, url, _headers, body, _timeout = fake.calls[0]
        self.assertEqual((method, body), ("GET", None))
        self.assertTrue(url.startswith(RELAY + "?"), url)
        self.assertIn("RID=RID1", url)

    def test_503_on_status_raises_with_http_error_cause(self):
        self.install((503, {}, b"maintenance"))
        client = blast_ncbi.NCBIBlastClient(min_request_interval=0)
        with self.assertRaises(BlastAnalysisError) as caught:
            client.status("RID1")
        cause = caught.exception.__cause__
        self.assertIsInstance(cause, urllib.error.HTTPError)
        self.assertEqual(cause.code, 503)
        self.assertIn("maintenance", str(caught.exception))
        self.assertTrue(blast_ncbi._is_transient_ncbi_error(caught.exception))


class ResponseShapeTests(TransportTestCase):
    def test_response_is_a_context_manager_with_headers_and_status(self):
        self.install(ok(b"abc", {"Content-Type": "text/plain; charset=iso-8859-1", "X-Test": "1"}))
        with urllib.request.urlopen("https://api.example.test/a", timeout=5) as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers.get_content_charset(), "iso-8859-1")
            self.assertEqual(response.headers.get("x-test"), "1")
            self.assertEqual(response.read(), b"abc")

    def test_http_error_carries_retry_after_and_body(self):
        self.install((429, {"Retry-After": "9"}, b"body"))
        with self.assertRaises(urllib.error.HTTPError) as caught:
            urllib.request.urlopen("https://api.example.test/a")
        self.assertEqual(caught.exception.code, 429)
        self.assertEqual(caught.exception.headers.get("Retry-After"), "9")
        self.assertEqual(caught.exception.read(), b"body")
        caught.exception.close()

    def test_transport_failure_is_url_error_and_timeout_stays_timeout(self):
        self.install(RuntimeError("network down"))
        with self.assertRaises(urllib.error.URLError):
            urllib.request.urlopen("https://api.example.test/a")
        net_transport.uninstall_transport()
        self.install(TimeoutError("slow"))
        with self.assertRaises(TimeoutError):
            urllib.request.urlopen("https://api.example.test/a")

    def test_timeout_is_passed_and_unlisted_urls_pass_unchanged(self):
        fake = self.install(ok(b""))
        urllib.request.urlopen("https://other.example.test/x", timeout=12)
        self.assertEqual(fake.calls[0][1], "https://other.example.test/x")
        self.assertEqual(fake.calls[0][4], 12)

    def test_request_method_and_bytes_body_pass_through(self):
        fake = self.install(ok(b""))
        request = urllib.request.Request("https://other.example.test/x", data=b"a=1", method="POST")
        urllib.request.urlopen(request)
        self.assertEqual(fake.calls[0][:2], ("POST", "https://other.example.test/x"))
        self.assertEqual(fake.calls[0][3], b"a=1")


class UninstallTests(TransportTestCase):
    def test_uninstall_restores_the_originals(self):
        original = urllib.request.urlopen
        original_blast = blast_ncbi.urlopen
        self.install(ok(b""))
        self.assertIsNot(urllib.request.urlopen, original)
        self.assertIsNot(blast_ncbi.urlopen, original_blast)
        net_transport.uninstall_transport()
        self.assertIs(urllib.request.urlopen, original)
        self.assertIs(blast_ncbi.urlopen, original_blast)

    def test_install_twice_keeps_the_true_originals(self):
        original = urllib.request.urlopen
        self.install(ok(b""))
        self.install(ok(b""))
        net_transport.uninstall_transport()
        self.assertIs(urllib.request.urlopen, original)


class EndpointForTests(TransportTestCase):
    NCBI = "https://blast.ncbi.nlm.nih.gov/Blast.cgi"

    def test_a_listed_url_gives_its_replacement(self):
        self.install(ok(b""))
        self.assertEqual(net_transport.endpoint_for(self.NCBI), RELAY)

    def test_an_unlisted_url_gives_none(self):
        self.install(ok(b""))
        self.assertIsNone(net_transport.endpoint_for("https://example.test/other"))

    def test_without_endpoints_there_is_none(self):
        self.install(ok(b""), endpoints={})
        self.assertIsNone(net_transport.endpoint_for(self.NCBI))

    def test_nothing_installed_gives_none_and_uninstall_forgets(self):
        self.assertIsNone(net_transport.endpoint_for(self.NCBI))
        self.install(ok(b""))
        net_transport.uninstall_transport()
        self.assertIsNone(net_transport.endpoint_for(self.NCBI))

    def test_the_query_string_is_not_part_of_the_answer(self):
        self.install(ok(b""))
        self.assertEqual(net_transport.endpoint_for(self.NCBI + "?CMD=Get"), RELAY + "?CMD=Get")


class TimeoutDetectionTests(unittest.TestCase):
    def test_a_named_timeout_error_is_a_timeout(self):
        class JsError(Exception):
            name = "TimeoutError"

        self.assertTrue(net_transport.is_timeout(JsError("The operation was aborted.")))

    def test_the_message_text_is_the_fallback(self):
        self.assertTrue(net_transport.is_timeout(Exception("request timed out")))
        self.assertTrue(net_transport.is_timeout(Exception("Timeout while waiting")))

    def test_other_failures_are_not_timeouts(self):
        class JsError(Exception):
            name = "NetworkError"

        self.assertFalse(net_transport.is_timeout(JsError("Failed to execute 'send'")))
        self.assertFalse(net_transport.is_timeout(OSError("refused")))


if __name__ == "__main__":
    unittest.main()
