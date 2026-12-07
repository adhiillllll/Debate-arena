"""
Entrypoint 1: FastAPI application served by Uvicorn.

Usage:
    uvicorn api_server:app --host 0.0.0.0 --port 8000 --reload
"""

from collections import deque
from math import ceil
from time import monotonic

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from debate_ai.api.router import api_router

app = FastAPI(title="Debate Arena AI API")
app.include_router(api_router)

_AI_PATHS = frozenset({"/ai/ingest", "/ai/topic-brief", "/ai/generate-report",
                       "/ai/brief", "/ai/report"})
_WINDOW_SECONDS = 60
_MAX_REQUESTS = 30
_MAX_BUCKETS = 10_000
_requests: dict[tuple[str, str], deque[float]] = {}
_next_sweep = 0.0


def _retry_after(path: str, client_ip: str) -> int:
    global _next_sweep
    now = monotonic()
    cutoff = now - _WINDOW_SECONDS
    if now >= _next_sweep:
        expired = [key for key, times in _requests.items() if times[-1] <= cutoff]
        for key in expired:
            del _requests[key]
        _next_sweep = now + 1

    key = (path, client_ip)
    times = _requests.get(key)
    if times is None:
        if len(_requests) >= _MAX_BUCKETS:
            return 1
        times = _requests[key] = deque()
    while times and times[0] <= cutoff:
        times.popleft()
    if len(times) >= _MAX_REQUESTS:
        return ceil(times[0] - cutoff)
    times.append(now)
    return 0


@app.middleware("http")
async def limit_ai_requests(request: Request, call_next):
    path = request.url.path.rstrip("/")
    if request.method == "POST" and path in _AI_PATHS:
        # Uvicorn supplies the peer address and handles trusted proxy headers.
        retry_after = _retry_after(path, request.client.host if request.client else "unknown")
        if retry_after:
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests."},
                headers={"Retry-After": str(retry_after), "X-RateLimit-Remaining": "0"},
            )
    return await call_next(request)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("api_server:app", host="0.0.0.0", port=8000, reload=True)
