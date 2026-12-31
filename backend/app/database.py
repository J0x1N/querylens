import psycopg

from app.config import settings


def connect() -> psycopg.Connection:
    """Connect to the demo database with the read-only role."""
    return psycopg.connect(
        host=settings.db_host,
        port=settings.db_port,
        dbname=settings.db_name,
        user=settings.db_user,
        password=settings.db_password,
        connect_timeout=3,
    )


def connect_lab() -> psycopg.Connection:
    """Connect to the isolated lab database used by experiments and benchmarks."""
    return psycopg.connect(
        host=settings.db_host,
        port=settings.db_port,
        dbname=settings.lab_db_name,
        user=settings.lab_db_user,
        password=settings.lab_db_password,
        connect_timeout=3,
    )
