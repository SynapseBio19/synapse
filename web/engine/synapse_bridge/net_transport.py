# SPDX-License-Identifier: AGPL-3.0-or-later
"""Network transport for the browser: `urlopen` replaced at the HTTP layer.

Python's own urllib cannot open a TLS connection in Pyodide, but the browser can: a synchronous
XMLHttpRequest (allowed in a Web Worker) answers the same call. `install_transport` swaps
`urllib.request.urlopen`, and the name `urlopen` the BLAST client imported, for a function that hands the
request to an `open_request` callable and wraps the reply in the objects urllib would have produced, so the
unchanged literature and BLAST code (its throttling, retries and error handling) runs as it does natively.

`open_request(method, url, headers, body, timeout)` returns `(status, headers, body_bytes)`; `timeout` is in
seconds, as for urlopen. It raises `TimeoutError` for a timeout and anything else for a transport failure.
"""

from __future__ import annotations

import email.message
import io
import socket
import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Any
from urllib.parse import urlsplit

OpenRequest = Callable[[str, str, dict[str, str], "bytes | None", float], "tuple[int, dict[str, str], bytes]"]

DEFAULT_TIMEOUT_SECONDS = 30.0

_installed: dict[str, Any] | None = None
_endpoints: dict[str, str] = {}


class _Response:
    """What `urlopen` returns: a context manager with `read`, `headers`, `status`."""

    def __init__(self, url: str, status: int, headers: email.message.Message, body: bytes) -> None:
        self.url = url
        self.status = status
        self.code = status
        self.reason = ""
        self.headers = headers
        self._stream = io.BytesIO(body)

    def read(self, amount: int = -1) -> bytes:
        return self._stream.read(amount)

    def geturl(self) -> str:
        return self.url

    def getcode(self) -> int:
        return self.status

    def close(self) -> None:
        self._stream.close()

    def __enter__(self) -> "_Response":
        return self

    def __exit__(self, *exc_info: object) -> None:
        self.close()


def _message(headers: dict[str, str]) -> email.message.Message:
    message = email.message.Message()
    for name, value in headers.items():
        message[name] = value
    return message


def _rewrite(url: str, endpoints: dict[str, str]) -> str:
    """Replace scheme+host+path when it is a listed endpoint; the query string is kept."""
    parts = urlsplit(url)
    base = f"{parts.scheme}://{parts.netloc}{parts.path}"
    target = endpoints.get(base)
    if target is None:
        return url
    if parts.query:
        target += ("&" if "?" in target else "?") + parts.query
    return target


def _make_urlopen(open_request: OpenRequest, endpoints: dict[str, str]) -> Callable[..., _Response]:
    def urlopen(url: "str | urllib.request.Request", data: Any = None, timeout: Any = None, **_ignored: Any) -> _Response:
        request = url if isinstance(url, urllib.request.Request) else urllib.request.Request(url, data=data)
        body = request.data
        if isinstance(body, str):
            body = body.encode("utf-8")
        elif body is not None and not isinstance(body, bytes):
            body = bytes(body)  # type: ignore[arg-type]
        headers = {name: value for name, value in request.header_items() if name.lower() != "user-agent"}
        if body is not None and not any(name.lower() == "content-type" for name in headers):
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        seconds = DEFAULT_TIMEOUT_SECONDS if timeout is None or timeout is socket._GLOBAL_DEFAULT_TIMEOUT else float(timeout)
        final_url = _rewrite(request.full_url, endpoints)
        try:
            status, reply_headers, reply_body = open_request(request.get_method(), final_url, headers, body, seconds)
        except (TimeoutError, urllib.error.URLError):
            raise
        except Exception as exc:
            raise urllib.error.URLError(exc) from exc
        message = _message(reply_headers)
        if status >= 400:
            raise urllib.error.HTTPError(final_url, status, "HTTP Error", message, io.BytesIO(reply_body))
        return _Response(final_url, status, message, reply_body)

    return urlopen


def install_transport(open_request: OpenRequest, endpoints: dict[str, str]) -> None:
    """Route `urlopen` through `open_request`; `endpoints` maps original origin+path to a replacement URL."""
    global _installed
    from analyses._blast import ncbi

    if _installed is None:
        _installed = {"urllib": urllib.request.urlopen, "ncbi": ncbi.urlopen}
    _endpoints.clear()
    _endpoints.update(endpoints)
    replacement = _make_urlopen(open_request, dict(endpoints))
    urllib.request.urlopen = replacement
    ncbi.urlopen = replacement


def uninstall_transport() -> None:
    """Restore the original `urlopen` functions."""
    global _installed
    if _installed is None:
        return
    from analyses._blast import ncbi

    urllib.request.urlopen = _installed["urllib"]
    ncbi.urlopen = _installed["ncbi"]
    _installed = None
    _endpoints.clear()


def endpoint_for(url: str) -> "str | None":
    """The URL that `url` is sent to by the installed transport, or None when it is not mapped (or none is installed).

    The BLAST bridge asks for NCBI's URL: it is mapped only when a relay is configured, and the web app does not
    send a search to NCBI directly.
    """
    if _installed is None:
        return None
    target = _rewrite(url, _endpoints)
    return None if target == url else target


def _parse_headers(raw: str) -> dict[str, str]:
    headers: dict[str, str] = {}
    for line in raw.splitlines():
        name, separator, value = line.partition(":")
        if separator and name.strip():
            name = name.strip()
            value = value.strip()
            headers[name] = f"{headers[name]}, {value}" if name in headers else value
    return headers


def is_timeout(exc: BaseException) -> bool:
    """True when a JavaScript exception from a synchronous XMLHttpRequest is a timeout.

    The browser names it: a DOMException with `name == "TimeoutError"`. The message text is the fallback.
    """
    if getattr(exc, "name", None) == "TimeoutError":
        return True
    text = str(exc)
    return "Timeout" in text or "timed out" in text


# Turns the response text of an "x-user-defined" request (one character per byte, 0xF700 + byte) into bytes.
_DECODE_JS = (
    "(text) => { const n = text.length; const out = new Uint8Array(n);"
    " for (let i = 0; i < n; i += 1) out[i] = text.charCodeAt(i) & 0xff; return out; }"
)


def pyodide_open_request(method: str, url: str, headers: dict[str, str], body: "bytes | None", timeout: float) -> "tuple[int, dict[str, str], bytes]":
    """The default `open_request` in Pyodide: a synchronous XMLHttpRequest (valid in a Web Worker)."""
    from js import XMLHttpRequest  # type: ignore[import-not-found]  # only exists in Pyodide
    from pyodide.code import run_js  # type: ignore[import-not-found]
    from pyodide.ffi import to_js  # type: ignore[import-not-found]

    xhr = XMLHttpRequest.new()
    xhr.open(method, url, False)
    # Read the body as text with one character per byte (0xF700 + byte), which is decoded below.
    xhr.overrideMimeType("text/plain; charset=x-user-defined")
    try:
        xhr.timeout = int(timeout * 1000)
    except Exception:
        pass  # a synchronous request on the window thread refuses a timeout; the worker accepts it
    for name, value in headers.items():
        try:
            xhr.setRequestHeader(name, value)
        except Exception:
            pass  # a header the browser forbids is dropped by the browser itself
    try:
        xhr.send(None if body is None else to_js(body))
    except Exception as exc:
        if is_timeout(exc):
            raise TimeoutError(str(exc)) from exc
        raise OSError(str(exc)) from exc
    if xhr.status == 0:
        raise OSError("The network request failed.")
    payload = bytes(run_js(_DECODE_JS)(xhr.responseText or "").to_py())
    return int(xhr.status), _parse_headers(str(xhr.getAllResponseHeaders())), payload
