import json
from typing import Any, Awaitable, Callable, Dict

UPLOAD_LIMIT = 11 * 1024 * 1024
DEFAULT_LIMIT = 1024 * 1024
HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"no-referrer"),
    (b"strict-transport-security", b"max-age=31536000; includeSubDomains"),
]


class _TooLarge(Exception):
    pass


class HttpGuard:
    """Adds security headers and refuses large request bodies while they arrive, before they fill memory."""

    def __init__(self, app: Callable[..., Awaitable[None]]) -> None:
        self.app = app

    async def __call__(self, scope: Dict[str, Any], receive: Callable, send: Callable) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        limit = UPLOAD_LIMIT if scope["path"].endswith("/documents/upload") else DEFAULT_LIMIT
        started, too_large, received = False, False, 0

        async def guarded_send(message: Dict[str, Any]) -> None:
            nonlocal started
            # The framework may answer with its own error after the limit is hit; ours is clearer
            if too_large and not started:
                return
            if message["type"] == "http.response.start":
                started = True
                present = {name.lower() for name, _ in message.get("headers", [])}
                message = {**message, "headers": [*message.get("headers", []), *(h for h in HEADERS if h[0] not in present)]}
                if b"cache-control" not in present:
                    message["headers"].append((b"cache-control", b"no-store"))
            await send(message)

        async def counted_receive() -> Dict[str, Any]:
            nonlocal received, too_large
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                too_large = True
                raise _TooLarge
            return message

        declared = dict(scope["headers"]).get(b"content-length", b"")
        if declared.isdigit() and int(declared) > limit:
            too_large = True
        else:
            try:
                await self.app(scope, counted_receive, guarded_send)
            except _TooLarge:
                if started:
                    raise
        if too_large and not started:
            too_large = False
            body = json.dumps({"detail": f"Request is too large. The limit is {limit // (1024 * 1024)} MB."}).encode()
            await guarded_send({
                "type": "http.response.start",
                "status": 413,
                "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
            })
            await guarded_send({"type": "http.response.body", "body": body})
