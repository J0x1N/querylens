from collections.abc import Iterator
from contextlib import contextmanager
import logging

from fastapi import HTTPException
import psycopg

from app.sql_validation import SQLValidationError

logger = logging.getLogger("querylens.api")


def api_error(status_code: int, message: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"message": message})


@contextmanager
def handle_query_errors(database_label: str) -> Iterator[None]:
    """Translate validation and PostgreSQL failures into safe API errors."""
    try:
        yield
    except HTTPException:
        raise
    except SQLValidationError as exc:
        raise api_error(422, str(exc)) from None
    except psycopg.errors.QueryCanceled:
        raise api_error(
            408,
            "The query exceeded the configured execution limit. "
            "Reduce the work it does and try again.",
        ) from None
    except psycopg.OperationalError:
        logger.warning("Connection to the %s failed", database_label)
        raise api_error(503, f"Cannot connect to the {database_label}.") from None
    except psycopg.Error as exc:
        message = getattr(getattr(exc, "diag", None), "message_primary", None)
        logger.info("PostgreSQL rejected a query: %s", exc.sqlstate)
        raise api_error(400, message or "PostgreSQL could not run this query.") from None
    except Exception:
        logger.exception("Unexpected error while running a query")
        raise api_error(500, "The query could not be processed due to an internal error.") from None
