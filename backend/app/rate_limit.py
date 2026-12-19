import threading
import time
from collections import deque

from fastapi import HTTPException


class LoginLimiter:
    """Límite de intentos en memoria. Sirve con un solo proceso de la API."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 900) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._attempts: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            bucket = self._prune(key, now)
            if len(bucket) >= self.max_attempts:
                raise HTTPException(
                    status_code=429,
                    detail="Demasiados intentos fallidos. Espera unos minutos antes de volver a intentar.",
                )

    def record_failure(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            bucket = self._prune(key, now)
            bucket.append(now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)

    def clear_all(self) -> None:
        with self._lock:
            self._attempts.clear()

    def _prune(self, key: str, now: float) -> deque[float]:
        bucket = self._attempts.setdefault(key, deque())
        cutoff = now - self.window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        return bucket


login_limiter = LoginLimiter()
