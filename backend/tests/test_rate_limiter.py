import asyncio
import time

from app.services.rate_limiter import AsyncRateLimiter


def test_rate_limiter_spaces_requests() -> None:
    async def scenario() -> float:
        limiter = AsyncRateLimiter(min_interval_seconds=0.05)
        started_at = time.monotonic()
        await limiter.acquire()
        await limiter.acquire()
        return time.monotonic() - started_at

    elapsed = asyncio.run(scenario())

    assert elapsed >= 0.04


def test_rate_limiter_rejects_negative_interval() -> None:
    try:
        AsyncRateLimiter(min_interval_seconds=-1.0)
    except ValueError as exc:
        assert "negative" in str(exc)
    else:
        raise AssertionError("negative interval should be rejected")
