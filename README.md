# Job Agent

An AI-powered job application, candidate profile matching, and orchestration platform built as a modular monolith with isolated background workers.

---

## 🛠️ Stack Overview (100% Free / Open Source Core)

* **Web UI:** Next.js 15 (React 19, TypeScript)
* **API & Orchestration:** FastAPI (Python 3.12 / 3.13, SQLAlchemy 2 Async, asyncpg, Alembic)
* **Database & Vector Search:** PostgreSQL 16 with `pgvector` & `citext`
* **Queue / Cache:** Redis 7 (BullMQ compatible)
* **Object Storage:** MinIO (S3-compatible, self-hosted, local)
* **AI Provider Protocol:** Bundled Ollama (local model for Docker Compose) / Google Gemini (optional API key) / Mock fallback
* **Automation Worker:** Playwright + TypeScript workers in an isolated container for authorized ATS flows (Greenhouse, Lever)

---

## 🚀 Quickstart with Docker Compose

1. **Copy environment variables:**
   ```bash
   cp .env.example .env
   ```

2. **Start the full local stack:**
   ```bash
   docker compose up --build --wait
   ```
   On the first run, Compose downloads the Ollama image and the `llama3.2` and `nomic-embed-text` models in the background while the API and website start. Answer suggestions become available after the model download completes; later starts reuse the saved model volume.

3. **Access Services:**
   * **Web Dashboard:** [http://localhost:3000](http://localhost:3000)
   * **API Docs (Swagger UI):** [http://localhost:8000/docs](http://localhost:8000/docs)
   * **MinIO Console:** [http://localhost:9001](http://localhost:9001) (`user: jobagent`, `password: jobagent-local-dev`)

4. **Verify Health & Alembic Migrations:**
   ```bash
   curl -s http://localhost:8000/health/ready
   docker compose exec api alembic current
   ```

5. **Seed Demo Data (Optional for immediate testing):**
   ```bash
   docker compose exec api python -m app.seed
   ```

---

## 💻 Running Without Docker (Native Local Setup)

If you don't have Docker installed yet, you can run the components directly:

### 1. Backend (FastAPI):
```bash
cd apps/api
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Next.js):
```bash
cd apps/web
npm install
npm run dev
```

### 3. Running Automated Tests:
```bash
# Inside docker container:
docker compose exec api pytest

# Or locally within apps/api/.venv:
cd apps/api
pytest
```

---

## 🚀 Production Cloud Deployment

To launch with production logging, restart policies, and resource configurations:

```bash
docker compose -f compose.prod.yaml up --build -d
```

Continuous integration is pre-configured with **GitHub Actions** in [`.github/workflows/ci.yml`](file:///.github/workflows/ci.yml) to automatically test and build the API, Web, and Worker services on every push.

---

## 📂 Repository Structure

```text
job-agent/
├── apps/
│   ├── api/                 # FastAPI service & Alembic migrations
│   │   ├── app/             # Application code (db, main, models, api)
│   │   ├── migrations/      # Database migrations
│   │   └── Dockerfile
│   └── web/                 # Next.js frontend
│       ├── app/             # App router pages & layouts
│       └── Dockerfile
├── compose.yaml             # Docker Compose orchestration
├── .env.example             # Default environment variables
└── ROADMAP.md               # Milestones & project tracking
```
