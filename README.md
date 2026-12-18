# Job Agent

Job Agent is a local job-search workspace with a web dashboard and an unpacked Chrome extension. Use it to find openings, review and fill application forms, track submissions and interviews, and draft recruiter outreach.

## What you can do

| Feature | What it does |
| --- | --- |
| **Find Jobs** | Import listings from supported public employer boards and feeds. Filter by country, work mode, and autofill support, or sort by primary résumé fit. |
| **Google Jobs** | Search by role and location through SerpApi, load more results, and save deduplicated listings per account. Filter by application status, select jobs across pages, and mark, undo, or remove saved entries. |
| **Fill this form** | Fill blank fields from your profile and saved answers. Job Agent can reuse clearly equivalent wording, draft open-ended responses, and flag uncertain or missing answers for review. Supported embedded forms and custom dropdowns work with site access granted. You submit the form yourself. |
| **Form answers** | Search, add, edit, or delete reviewed answers. Generate a Short, Medium, or Detailed draft, then review it before saving. |
| **Application tracker** | Sync Chrome Applied records to the web tracker, update status, log interviews, and open a specific application from the timeline. Chrome history is scoped to the active Job Agent account. |
| **Analytics and outreach** | Explore monthly and daily status changes, find public recruiting contacts with sources, and draft recruiter emails. Configure SMTP to send with a résumé attachment. |

## Run the website locally

You need Git, Docker with Compose v2, and Chrome for the extension. Run the commands from the folder containing `compose.yaml`.

1. Clone the repository.

   ```bash
   git clone https://github.com/kartik11m/Job-agent.git
   cd Job-agent
   ```

2. Create a local environment file.

   **PowerShell**

   ```powershell
   Copy-Item .env.example .env
   ```

   **macOS or Linux**

   ```bash
   cp .env.example .env
   ```

3. Start Docker, then build and start the services.

   ```bash
   docker compose up -d --build
   docker compose ps -a
   ```

   Compose applies database migrations before starting the API. On the first run, the `ollama-model` service downloads `llama3.2` and `nomic-embed-text`. The website can start while those downloads continue. Check their progress with `docker compose logs -f ollama-model`.

4. Open the [web dashboard](http://localhost:3000), sign in or register, and complete the **Profile Wizard**. Upload a résumé in **Resumes** and set your primary résumé for matching.

| Local service | URL |
| --- | --- |
| Web dashboard | [localhost:3000](http://localhost:3000) |
| API documentation | [localhost:8000/docs](http://localhost:8000/docs) |
| API readiness | [localhost:8000/health/ready](http://localhost:8000/health/ready) |
| MinIO console | [localhost:9001](http://localhost:9001) |

If the site does not load, check `docker compose logs --tail=100 migrate api web`. To stop the services and keep their data, run `docker compose down`.

## Load the Chrome extension

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the repository’s [apps/extension](apps/extension) folder. No extension build is required.
3. Pin **Job Agent Companion** from Chrome’s Extensions menu, then refresh the local web dashboard. The **Application inbox** shows **Connected to Chrome** when the extension is available.
4. To try autofill, open the [practice form](http://localhost:3000/form-assist-test.html) and choose **Fill this form** in the extension popup. Use the review panel to jump to missing fields and inspect AI drafts.

After updating the source, click **Reload** on the Job Agent card in `chrome://extensions`, then refresh any open dashboard or form tabs.

## Optional provider configuration

Add provider values to your local `.env`. Keep that file out of Git. Restart the API after changing Compose environment variables with `docker compose up -d api`.

| Setting | Enables |
| --- | --- |
| `GEMINI_API_KEY` | Optional Gemini access. The Compose stack includes local Ollama for AI features. Check **Settings → AI Provider** to see the active configuration. |
| `SERPAPI_API_KEY` | Google Jobs search. Job Agent caps requests at 250 per UTC month across the shared key, including **Load More**. Browsing saved listings uses no SerpApi credits. |
| `OUTREACH_TAVILY_API_KEY` | Public web search for recruiting contacts. |
| `OUTREACH_SMTP_HOST`, `OUTREACH_SMTP_PORT`, `OUTREACH_SMTP_USER`, `OUTREACH_SMTP_PASSWORD` | Sending outreach emails with résumé attachments. Set `OUTREACH_OWNER_EMAIL` if the Job Agent account differs from the SMTP login. |

## Project layout

- [apps/web](apps/web) contains the Next.js website.
- [apps/api](apps/api) contains the FastAPI service and Alembic migrations.
- [apps/extension](apps/extension) contains the Manifest V3 Chrome extension.
- [compose.yaml](compose.yaml) defines the web, API, worker, PostgreSQL, Redis, MinIO, and Ollama services.
- [CHECKPOINT.md](CHECKPOINT.md) records recent changes and verification status.
