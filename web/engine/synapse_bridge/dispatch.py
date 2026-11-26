# SPDX-License-Identifier: AGPL-3.0-or-later
"""Message dispatcher: {id, fn, args} in, {id, ok | error} out."""

from __future__ import annotations

from typing import Any, Callable

REGISTRY: dict[str, Callable[..., Any]] = {}


def register(name: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Register a bridge function under `name`."""

    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        if name in REGISTRY:
            raise ValueError(f"Bridge function already registered: {name}")
        REGISTRY[name] = func
        return func

    return decorator


def handle(message: dict) -> dict:
    """Run one bridge call; never raises."""
    msg_id = message.get("id")
    fn = message.get("fn")
    try:
        func = REGISTRY.get(fn) if isinstance(fn, str) else None
        if func is None:
            return _error(msg_id, "input", f"Unknown bridge function: {fn}")
        return {"id": msg_id, "ok": func(**(message.get("args") or {}))}
    except (ValueError, FileNotFoundError) as exc:
        return _error(msg_id, "input", str(exc))
    except Exception as exc:  # noqa: BLE001 - the bridge must report, not crash
        return _error(msg_id, "internal", f"{type(exc).__name__}: {exc}")


def _error(msg_id: Any, kind: str, message: str) -> dict:
    return {"id": msg_id, "error": {"kind": kind, "message": message}}
