import asyncio
from collections import defaultdict, deque
import math
import time
from typing import Callable, Deque, Dict
from fastapi import Depends, HTTPException, Request, status

from app.core.auth import get_current_tenant
from app.core.config import settings
from app.schemas.auth import TenantContext


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()

    async def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        if not settings.RATE_LIMIT_ENABLED:
            return

        now = time.monotonic()
        cutoff = now - window_seconds

        async with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                retry_after = max(1, math.ceil(bucket[0] + window_seconds - now))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Rate limit exceeded. Retry in {retry_after}s.",
                    headers={"Retry-After": str(retry_after)},
                )

            bucket.append(now)

    def reset(self) -> None:
        self._buckets.clear()


_limiter = SlidingWindowRateLimiter()


def reset_rate_limits() -> None:
    _limiter.reset()


def get_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("X-Forwarded-For", "").strip()
    if forwarded_for:
        first_ip = forwarded_for.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit_by_ip(max_requests: int = 15, window_seconds: int = 60) -> Callable:
    async def _dependency(request: Request) -> None:
        ip = get_client_ip(request)
        key = f"ip:{request.url.path}:{ip}"
        await _limiter.check(key=key, max_requests=max_requests, window_seconds=window_seconds)

    return _dependency


def rate_limit_by_user(max_requests: int = 12, window_seconds: int = 60) -> Callable:
    async def _dependency(
        request: Request,
        tenant: TenantContext = Depends(get_current_tenant),
    ) -> None:
        key = f"user:{request.url.path}:{tenant.user_id}"
        await _limiter.check(key=key, max_requests=max_requests, window_seconds=window_seconds)

    return _dependency
