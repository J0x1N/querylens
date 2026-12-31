# QueryLens

QueryLens is a local web application for understanding how PostgreSQL runs a query and for testing whether an optimization really helps. It runs read-only SQL against a demo database, shows the measured execution plan, points out potentially expensive operations with the evidence behind each one, and measures the effect of an index before you decide to create it.

## Main features

**Query Analyzer**

- SQL editor with example queries, formatting, saving, and Ctrl/⌘ + Enter execution.
- Expandable plan tree and interactive flow diagram, both built from the plan PostgreSQL returned. Selecting a node in one selects it in the other.
- Per-node details: time spent in the node itself, rows, loops, cost, buffers, memory, conditions, and an explanation of the operation.
- Findings from explainable rules: selective sequential scans, wrong row estimates, sorts and hashes that spill to disk, repeated inner scans, and more. A finding can suggest an index and open it as an experiment.
- Result rows (first 200) and the unmodified `EXPLAIN` JSON.

**Experiments**: compare a query before and after adding a B-tree, hash, or BRIN index. A result only counts as faster or slower when the measured ranges do not overlap, and QueryLens tells you when the planner ignored the index.

**Benchmarks**: repeat a query with fixed settings (`work_mem`, parallel workers, JIT) on 10,000, 100,000, and 500,000 sales. Shows median, mean, 95th percentile, deviation, and distribution. Exports to CSV and JSON.

**Schema, saved queries, and scenarios**: explore tables, indexes, and foreign keys read from the catalog. Export saved queries, experiments, and benchmarks to one file and import it elsewhere.

## Technology stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS 4, CodeMirror 6, and lucide-react.
- Backend: Python 3.13, FastAPI, Uvicorn, psycopg, and pglast (the PostgreSQL parser).
- Databases: PostgreSQL 17 for the analyzed data; SQLite for saved queries and history.
- Containers: Docker and Docker Compose; Nginx serves the built frontend and proxies `/api` to FastAPI.

## Architecture

```text
Browser → Nginx → FastAPI ─┬→ querylens      demo database, read-only role
                           ├→ querylens_lab  copies in three volumes, used by experiments and benchmarks
                           └→ SQLite         saved queries, experiment and benchmark history
```

### How queries are kept safe

- Every query is parsed with PostgreSQL's own grammar. Only a single `SELECT` (including `WITH ... SELECT`) is accepted.
- Queries run in read-only transactions with a 10-second statement timeout. `EXPLAIN ANALYZE` executes the query.
- The analyzer uses a role that can only read the demo tables.
- Experiments use a different role that can only connect to the lab database. The index is created in a transaction that is always rolled back, so nothing remains even if a run is interrupted.
- Lab runs execute one at a time, so they do not distort each other's timings.

QueryLens has no user accounts. Compose publishes its ports on `127.0.0.1` only; do not expose them to a network.

## Repository structure

```text
frontend/                  React and TypeScript application
backend/app/               FastAPI application
backend/tests/             Pytest suite
backend/database/init/     Demo schema, roles, and lab database setup
docker-compose.yml         Full-stack services
.env.example               Local demo environment template
TODO.md                    Roadmap and verification history
```

## Run with Docker Compose

Install Docker Desktop, clone this repository, and run from its root:

```sh
cp .env.example .env
docker compose up --build -d
```

In PowerShell, use `Copy-Item .env.example .env` for the first command.

Open <http://localhost:3000>. The first start takes longer because it generates the demo data. Stop the services with `docker compose down`, which keeps your data.

### Upgrading from an earlier version

The database scripts only run when the data volume is first created, so a database from version 1 has no lab. Add `QUERYLENS_LAB_PASSWORD` to `.env` and recreate the database. This deletes the demo database, which only holds generated data:

```sh
docker compose down
docker volume rm querylens_querylens_pgdata
docker compose up --build -d
```

The volume name starts with the project folder name; check it with `docker volume ls`.

## Environment configuration

| Variable | Purpose |
|---|---|
| `POSTGRES_ADMIN_PASSWORD` | PostgreSQL administrator password |
| `QUERYLENS_DB_PASSWORD` | Password of the read-only role |
| `QUERYLENS_LAB_PASSWORD` | Password of the lab role |
| `QUERYLENS_DB_PORT` | Host port for PostgreSQL. Defaults to `55432` |
| `QUERYLENS_WEB_PORT` | Host port for the web app. Defaults to `3000` |

The passwords in `.env.example` are for local demonstration only. Do not commit `.env`.

When running the API directly, it also reads `QUERYLENS_DB_HOST`, `QUERYLENS_STATEMENT_TIMEOUT_MS` (10000), `QUERYLENS_LAB_BUDGET_SECONDS` (120), `QUERYLENS_RESULT_ROW_LIMIT` (200), and `QUERYLENS_DATA_DIR` (`data`).

## Run components locally

You need Node.js 22.12+ and Python 3.13. Start PostgreSQL with `docker compose up -d db`, then run the API from `backend/`:

```sh
python3.13 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
export QUERYLENS_DB_PORT=55432
export QUERYLENS_DB_PASSWORD=querylens_local_readonly
export QUERYLENS_LAB_PASSWORD=querylens_local_lab
uvicorn app.main:app --reload --port 8000
```

In PowerShell, activate the environment with `.\.venv\Scripts\Activate.ps1` and set variables with `$env:NAME = 'value'`.

In another terminal, run the frontend from `frontend/`:

```sh
npm ci
npm run dev
```

Vite serves <http://localhost:5173> and proxies `/api` to port 8000.

## Running tests

```sh
cd frontend && npm test && npm run build
cd backend && pytest
```

The backend integration tests need the Compose database and the variables above. Enable them with `QUERYLENS_INTEGRATION=1 pytest`.

## API overview

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | API and database status |
| `GET /api/schema` | Tables, columns, indexes, and foreign keys |
| `POST /api/analyze` | Measured plan and findings for `{"query": "SELECT ..."}` |
| `POST /api/rows`, `POST /api/format` | Result rows and formatted SQL |
| `GET /api/lab` | Data volumes and tables of the lab |
| `/api/experiments`, `/api/benchmarks` | Run, list, read, and delete |
| `GET /api/benchmarks/{id}/export` | CSV or JSON export |
| `/api/queries` | Saved queries |
| `GET`, `POST /api/scenario` | Export and import everything |

FastAPI's interactive documentation is at <http://localhost:8000/docs> when the API runs directly.

## Limits of the measurements

- Time spent in a node is derived from PostgreSQL's per-loop averages. It is an approximation in parallel plans and in plans with subqueries.
- Benchmarks run on your machine, so other programs affect them. Compare results from the same machine and PostgreSQL version.
- Estimated costs are planner units, not time.

## License

QueryLens is licensed under the [MIT License](LICENSE). Third-party attributions are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); dependencies retain their own licenses.
