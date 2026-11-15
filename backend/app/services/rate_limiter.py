import asyncio
import time
from collections.abc import Callable


class AsyncRateLimiter:
    def __init__(
        self,
        min_interval_seconds: float = 1.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if min_interval_seconds < 0:
            raise ValueError("min_interval_seconds must not be negative")
        self._min_interval_seconds = min_interval_seconds
        self._clock = clock
        self._lock = asyncio.Lock()
        self._next_allowed = 0.0

    async def acquire(self) -> None:
        async with self._lock:
            now = self._clock()
            delay = self._next_allowed - now
            if delay > 0:
                await asyncio.sleep(delay)
                now = self._clock()
            self._next_allowed = now + self._min_interval_seconds
