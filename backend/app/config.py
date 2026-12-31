from dataclasses import dataclass
import os


@dataclass(frozen=True)
class Settings:
    db_host: str
    db_port: int
    db_name: str
    db_user: str
    db_password: str
    lab_db_name: str
    lab_db_user: str
    lab_db_password: str
    statement_timeout_ms: int
    lab_budget_seconds: int
    result_row_limit: int
    data_dir: str

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            db_host=os.getenv("QUERYLENS_DB_HOST", "localhost"),
            db_port=int(os.getenv("QUERYLENS_DB_PORT", "5432")),
            db_name=os.getenv("QUERYLENS_DB_NAME", "querylens"),
            db_user=os.getenv("QUERYLENS_DB_USER", "querylens_readonly"),
            db_password=os.getenv("QUERYLENS_DB_PASSWORD", ""),
            lab_db_name=os.getenv("QUERYLENS_LAB_DB_NAME", "querylens_lab"),
            lab_db_user=os.getenv("QUERYLENS_LAB_DB_USER", "querylens_lab"),
            lab_db_password=os.getenv("QUERYLENS_LAB_PASSWORD", ""),
            statement_timeout_ms=int(
                os.getenv("QUERYLENS_STATEMENT_TIMEOUT_MS", "10000")
            ),
            lab_budget_seconds=int(os.getenv("QUERYLENS_LAB_BUDGET_SECONDS", "120")),
            result_row_limit=int(os.getenv("QUERYLENS_RESULT_ROW_LIMIT", "200")),
            data_dir=os.getenv("QUERYLENS_DATA_DIR", "data"),
        )


settings = Settings.from_env()
