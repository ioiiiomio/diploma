"""One JSON error shape for the whole API: {"code": "...", "message": "..."}.

`code` values are stable; the frontend translates them (locales/*.json -> errors.<code>).
"""
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError, OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException

log = logging.getLogger(__name__)


class AppError(Exception):
    def __init__(self, status_code: int, code: str, message: str | None = None, **extra):
        self.status_code = status_code
        self.code = code
        self.message = message or code.replace("_", " ").capitalize()
        self.extra = extra
        super().__init__(self.message)


def _body(code: str, message: str, extra: dict | None = None) -> dict:
    body = {"code": code, "message": message}
    if extra:
        body["details"] = extra
    return body


_HTTP_CODES = {
    401: "not_authenticated",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    413: "file_too_large",
    429: "rate_limited",
}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError):
        return JSONResponse(status_code=exc.status_code, content=_body(exc.code, exc.message, exc.extra))

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_: Request, exc: StarletteHTTPException):
        code = _HTTP_CODES.get(exc.status_code, "http_error")
        return JSONResponse(status_code=exc.status_code, content=_body(code, str(exc.detail)))

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError):
        first = exc.errors()[0] if exc.errors() else {}
        loc = ".".join(str(p) for p in first.get("loc", []) if p not in ("body", "query", "form"))
        msg = f"{loc}: {first.get('msg', 'invalid value')}" if loc else first.get("msg", "invalid request")
        return JSONResponse(status_code=422, content=_body("validation_error", msg, {"field": loc or None}))

    async def _db_unavailable(_: Request, exc: Exception):
        log.error("database unavailable: %s", exc)
        return JSONResponse(status_code=503, content=_body("service_unavailable", "The service is temporarily unavailable."))

    app.add_exception_handler(OperationalError, _db_unavailable)
    app.add_exception_handler(InterfaceError, _db_unavailable)

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception):
        log.exception("unhandled error", exc_info=exc)
        return JSONResponse(status_code=500, content=_body("internal_error", "Internal server error"))
