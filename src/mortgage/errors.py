from __future__ import annotations

from typing import Any


class DomainError(Exception):
    status = 400
    code = "BAD_REQUEST"

    def __init__(self, message: str, *, code: str | None = None, details: dict[str, Any] | None = None, status: int | None = None) -> None:
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        if status:
            self.status = status
        self.details = details or {}


class Unauthenticated(DomainError):
    status, code = 401, "UNAUTHENTICATED"


class Forbidden(DomainError):
    status, code = 403, "FORBIDDEN"


class PolicyDenied(DomainError):
    status, code = 403, "POLICY_DENIED"


class NotFound(DomainError):
    status, code = 404, "NOT_FOUND"


class Conflict(DomainError):
    status, code = 409, "CONFLICT"


class Invalid(DomainError):
    status, code = 422, "INVALID"


class RateLimited(DomainError):
    status, code = 429, "RATE_LIMITED"


class Unavailable(DomainError):
    status, code = 503, "UNAVAILABLE"
