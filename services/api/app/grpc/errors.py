"""Map gRPC failures to the API's single error envelope (N1: never leak transport details)."""

import grpc

from app.errors import ApiError

_MAP: dict[grpc.StatusCode, tuple[int, str, str]] = {
    grpc.StatusCode.INVALID_ARGUMENT: (422, "INVALID_REQUEST", "The request was rejected."),
    grpc.StatusCode.NOT_FOUND: (404, "NOT_FOUND", "Run not found."),
    grpc.StatusCode.ALREADY_EXISTS: (409, "RUN_CONFLICT", "A run is already in progress."),
    grpc.StatusCode.FAILED_PRECONDITION: (409, "RUN_CONFLICT", "A run is already in progress."),
    grpc.StatusCode.RESOURCE_EXHAUSTED: (429, "RATE_LIMITED", "Upstream rate limit reached."),
    grpc.StatusCode.UNAVAILABLE: (503, "INGESTION_UNAVAILABLE", "Ingestion service unavailable."),
    grpc.StatusCode.DEADLINE_EXCEEDED: (504, "INGESTION_TIMEOUT", "Ingestion service timed out."),
}


def status_of(exc: grpc.RpcError) -> grpc.StatusCode:
    """`grpc.aio.AioRpcError` is not a `grpc.Call`, so duck-type `.code()`."""
    code = getattr(exc, "code", None)
    value = code() if callable(code) else None
    return value if isinstance(value, grpc.StatusCode) else grpc.StatusCode.UNKNOWN


def to_api_error(exc: grpc.RpcError) -> ApiError:
    code = status_of(exc)
    status, name, message = _MAP.get(code, (502, "INGESTION_ERROR", "Ingestion service error."))
    details = getattr(exc, "details", None)
    detail = details() if callable(details) else None
    # INVALID_ARGUMENT details are user-facing validation text (e.g. SSRF refusal); others are not.
    shown = detail if code == grpc.StatusCode.INVALID_ARGUMENT and detail else message
    return ApiError(status, name, shown)
