# Local Development

The Vite dev server talks directly to a backend on `http://localhost:4001`
([backend-rs](https://github.com/slawekradzyminski/backend-rs)), and that backend's `local`
profile points its Ollama endpoints at a mock on `http://localhost:11434`
([ollama-mock-rs](https://github.com/slawekradzyminski/ollama-mock-rs)). In production the
gateway sends `/api/v1/ollama/*` to llm-service instead; locally the backend's own Ollama
handlers answer the same paths, so the frontend needs nothing extra.

## TL;DR for the daily workflow

| Service | Location | Command | Notes |
| --- | --- | --- | --- |
| Frontend (Vite) | `vite-react-frontend` | `npm install && npm run dev -- --host 0.0.0.0 --port 8081` | Includes hot reload and Tailwind JIT. |
| PostgreSQL | Docker | `docker run -d --name frontend-dev-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=testdb -p 20432:5432 postgres:19` | The backend's database. |
| Backend | `backend-rs` | `SPRING_PROFILES_ACTIVE=local SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:20432/testdb cargo run --release` | Listens on `http://localhost:4001`. The `local` profile points at the Ollama mock and exposes the local email outbox. |
| Ollama mock | `ollama-mock-rs` | `cargo run` | Streams deterministic responses on `http://localhost:11434`. |
| Warehouse service (optional) | `warehouse-service-rs` | See its README | Listens on `http://localhost:4003`. Needed for shipments, tracking, returns, purchasing and checkout stock; start the dev server with `VITE_WAREHOUSE_API_BASE_URL=http://localhost:4003`. |
| Payment service (optional) | `payment-service-rs` | See its README | Listens on `http://localhost:4004`. Needed for card payments; start the dev server with `VITE_PAYMENT_API_BASE_URL=http://localhost:4004`. |
| Notification service (optional) | `notification-service-rs` | See its README | Listens on `http://localhost:4005`. Needed for webhooks and My notifications; start the dev server with `VITE_NOTIFICATION_API_BASE_URL=http://localhost:4005`. |
| Delivery service (optional) | `delivery-service-rs` | See its README | Listens on `http://localhost:4006` and sends no CORS headers, so the delivery pages need it on the page's origin (a gateway). Otherwise start the dev server with `VITE_DELIVERY_ENABLED=false`. |

The `docker-compose.yml` in this repo is the Playwright/CI stack. It builds this frontend into its production nginx image, starts backend, warehouse-service, payment-service, notification-service, llm-service, delivery-service and the Ollama mock (awesome-localstack's lightweight images), then exposes the app and every API through an nginx gateway at `http://localhost:8081`.

## Step-by-step

1. **Database and backend**
   ```
   docker run -d --name frontend-dev-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=testdb -p 20432:5432 postgres:19
   cd ../backend-rs
   SPRING_PROFILES_ACTIVE=local \
   SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:20432/testdb \
   cargo run --release
   ```
   The `local` profile keeps password reset e-mails in the local outbox endpoint and sends `/api/v1/ollama/**` calls to the mock on `localhost:11434`. See backend-rs's `docs/behaviour.md` for the profiles.

2. **Ollama mock**
   ```
   cd ../ollama-mock-rs
   cargo run
   ```
   Scenario files in `scenarios/` define every chat/generate/tool response. Update those JSON files if you need new prompts and restart the mock.

3. **Frontend**
   ```
   cd ../vite-react-frontend
   npm install
   npm run dev -- --host 0.0.0.0 --port 8081
   ```
   Visit [http://localhost:8081](http://localhost:8081). Hot reload is on by default.

## Deterministic LLM behaviour

- `ollama-mock-rs` ships with curated prompts in its `scenarios/` directory (chat, tool-calling and /generate scenarios).
- The frontend hooks (`useOllamaChat`, `useOllamaGenerate`, `useOllamaToolChat`) stream SSE tokens through `/api/v1/ollama/*` (llm-service behind the gateway, the backend's own handlers in local development) so Playwright/Vitest can assert on real sequences instead of mocked fetch calls.
- When you toggle thinking in the chat, generate, or tools pages, the mock emits `thinking` fields per scenario so the transcript tests can cover reasoning output consistently.

## Optional docker-compose flow

If you prefer to keep everything inside containers for a quick smoke test or Playwright run:

```
docker compose up -d
./scripts/wait-for-backend.sh
./scripts/wait-for-frontend.sh
npx playwright test
```

Stop the stack with `docker compose down` when you are done. It publishes port 8081 like the Vite dev server, so stop one before starting the other (or set `GATEWAY_PORT`).

## Testing checklist

```
npm test             # Vitest (React Testing Library)
npx playwright test  # E2E suite - requires the docker compose gateway on :8081
```

Playwright logs in through the API, relies on deterministic Ollama output, and opens the traffic monitor WebSocket, so keep an eye on the backend console if you are debugging.

## Further reading

- `README.md` – high-level project overview plus testing guidelines.
- `docs/function-calling-flow.md` – deep dive into the LLM routing and how tool payloads are streamed through the UI.

## October 2026 runtime and dependency security maintenance

Use `nvm install && nvm use` to select Node 24.22.1. The manifest requires
`>=24.22.1 <25`; CI and image publication use that corrected baseline. The Docker
build stage pins `node:24.22.1-alpine` by its reviewed multi-platform digest.
The production container remains nginx and does not run Node.

Vitest/coverage/UI use 4.1.12 and Vite uses a corrected 8.3.x release. Compatible
transitive fixes and the typography selector-parser override remove the current
npm advisories without downgrading the application. Both full and production-only
audits report zero known vulnerabilities. Lint, typechecking, 533 coverage tests,
production build and isolated nginx container route/asset checks passed.
No auth, SSE or commerce logic changed; mutation scopes are unchanged.
The local source has not yet been published as a replacement application image.
