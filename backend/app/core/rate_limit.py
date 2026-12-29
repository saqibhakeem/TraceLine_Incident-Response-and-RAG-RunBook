import asyncio
from collections import defaultdict, deque
import math
import time
from typing import Callable, Deque, Dict
from fastapi import Depends, HTTPException, Request, status

from app.core.auth import get_current_tenant, get_current_user
from app.core.config import settings
from app.schemas.auth import AuthenticatedUser, TenantContext


SWEEP_EVERY = 500
KEEP_SECONDS = 3600


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()
        self._checks = 0

    async def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        if not settings.RATE_LIMIT_ENABLED:
            return

        now = time.monotonic()
        cutoff = now - window_seconds

        async with self._lock:
            self._checks += 1
            if self._checks % SWEEP_EVERY == 0:
                for old in [k for k, b in self._buckets.items() if not b or b[-1] < now - KEEP_SECONDS]:
                    del self._buckets[old]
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


async def limit_account(action: str, account: str, max_requests: int, window_seconds: int) -> None:
    await _limiter.check(key=f"account:{action}:{account}", max_requests=max_requests, window_seconds=window_seconds)


def rate_limit_by_login(max_requests: int, window_seconds: int) -> Callable:
    async def _dependency(request: Request, user: AuthenticatedUser = Depends(get_current_user)) -> None:
        await _limiter.check(key=f"login:{request.url.path}:{user.user_id}", max_requests=max_requests, window_seconds=window_seconds)

    return _dependency


def rate_limit_by_user(max_requests: int = 12, window_seconds: int = 60) -> Callable:
    async def _dependency(
        request: Request,
        tenant: TenantContext = Depends(get_current_tenant),
    ) -> None:
        key = f"user:{request.url.path}:{tenant.user_id}"
        await _limiter.check(key=key, max_requests=max_requests, window_seconds=window_seconds)

    return _dependency
