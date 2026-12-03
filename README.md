# Awesome Testing shop frontend

The React single-page app of the [awesome-localstack](https://github.com/slawekradzyminski/awesome-localstack)
shop: accounts, catalog, cart, checkout and payments, fulfilment, returns, webhooks, the LLM
workspace and the admin screens. It is published as the `slawekradzyminski/frontend` image
(3.16.0 in production at awesome.byst.re and aitesters.byst.re).

## Technology Stack

- **Frontend Framework**: React 19 with TypeScript
- **Build Tool**: Vite 8
- **Styling**: Tailwind CSS 4 with custom components based on shadcn/ui
- **State Management**: TanStack Query 5 for server state
- **Routing**: React Router 8
- **HTTP Client**: Axios
- **Authentication**: JWT-based authentication

## Project Structure

```
src/
├── components/         # Reusable UI components
│   ├── ui/            # Base UI components
│   └── ProtectedRoute.tsx  # Auth wrapper component
├── lib/               # Utilities and API client
│   ├── api.ts         # Axios instance and API endpoints
│   └── utils.ts       # Utility functions
├── pages/             # Page components
├── types/             # TypeScript type definitions
└── App.tsx            # Main application component
```

## Features

- User authentication (login/register)
- Protected routes with automatic token verification
- Role-based access control (Admin/Client roles)
- User management:
  - View all users
  - Edit user details (admin only)
  - Delete users (admin only)
- Modern UI components
- Type-safe API calls
- QR code generator
- Responsive design
- Ecommerce features
- Admin dashboard
- LLM assistant workspace with dedicated **Chat**, **Generate**, and **Tools** modes
- Courier deliveries: `/orders/:id/delivery` (one order's delivery) and `/deliveries` (admin and
  warehouse list), rendered by delivery-service's micro-frontend (see [Micro-frontends](#micro-frontends))

### LLM Assistant overview

- `/llm` is a landing page that explains when to use each mode and links to `/llm/chat`, `/llm/generate`, and `/llm/tools`.
- All three modes use one default model, set at build time with `VITE_DEFAULT_OLLAMA_MODEL` (the Dockerfile default is `hf.co/prism-ml/Bonsai-27B-gguf:Q1_0`, shown as "Bonsai 27B · 1-bit").
- **Chat** streams conversations and can expose the model’s thinking traces on demand.
- **Generate** uses a single-prompt workflow with the same temperature + thinking controls.
- **Tools** is the catalog/Grokipedia playground, showing live tool call notices, tool outputs, and the same opt-in thinking control for tool-focused runs.
- The Tools mode fetches runtime tool schemas from `/api/v1/ollama/chat/tools/definitions` and renders an expandable JSON viewer so you see exactly what’s passed to the LLM.
- Behind the gateway the four `/api/v1/ollama/*` paths are served by llm-service, not the backend. The frontend does not notice: it calls the same paths on the same origin.

## Development Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

The application will be available at http://localhost:8081.

`npm run dev` talks to a backend on `http://localhost:4001`; [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md) shows how to run one. For a containerized stack, run the same topology used by CI:

```bash
docker compose up -d
```

That builds this frontend into its production nginx image, keeps the services on the internal Docker network, and publishes a gateway on `http://localhost:8081`. Its services, images and gateway routes follow awesome-localstack's lightweight stack, the production service set.

## Runtime Profiles

The frontend supports one codepath across these runtime shapes:

- local Vite development
- Dockerized Vite development
- lightweight Docker runtime
- full Docker / localstack-style runtime
- server deployment behind a single public origin such as `https://awesome.byst.re`

Built frontend assets are expected to run same-origin with the backend gateway. Only Vite development mode talks directly to the backend by default.

The frontend expects the backend business API only under `/api/v1/...`. There is no old-path fallback for `/users/...`, `/email`, `/qr/create`, `/api/ollama/...`, or `/ws-traffic`.

## Environment Contract

The frontend runtime behavior is controlled by these environment variables. Vite reads them at build or dev-server time (`import.meta.env`); the nginx image does not read them at container start:

- `VITE_API_BASE_URL`
  Optional. Overrides the resolved API origin completely. Use this only when the frontend must call a non-default backend origin.
- `VITE_WAREHOUSE_ENABLED`
  Optional, default `true`. The warehouse board, My returns, admin returns and purchasing screens and order shipment tracking need warehouse-service. Set it to `false` for a build that runs without warehouse-service; the frontend then hides those screens and sends no requests to their endpoints. The Dockerfile accepts it as a build argument.
- `VITE_WAREHOUSE_API_BASE_URL`
  Optional. Origin of warehouse-service for shipments, order tracking, returns, suppliers, purchase orders and reorder suggestions. Defaults to the resolved API origin, which is correct behind the gateway. Set it to `http://localhost:4003` only when the Vite dev server talks to the services directly. The Dockerfile accepts it as a build argument.
- `VITE_PAYMENT_ENABLED`
  Optional, default `true`. Card payment screens need payment-service. Set it to `false` for a build that runs without payment-service; the frontend then hides those screens and sends no requests to their endpoints. The Dockerfile accepts it as a build argument.
- `VITE_PAYMENT_API_BASE_URL`
  Optional. Origin of payment-service for payments and the admin payment list. Defaults to the resolved API origin, which is correct behind the gateway. Set it to `http://localhost:4004` only when the Vite dev server talks to the services directly. The Dockerfile accepts it as a build argument.
- `VITE_NOTIFICATION_API_BASE_URL`
  Optional. Origin of notification-service for webhooks, webhook inboxes, the admin webhook list and My notifications (commerce emails). Defaults to the resolved API origin, which is correct behind the gateway. Set it to `http://localhost:4005` only when the Vite dev server talks to the services directly. The Dockerfile accepts it as a build argument.
- `VITE_DELIVERY_ENABLED`
  Optional, default `true`. The delivery pages need delivery-service. Set it to `false` for a build that runs without it; the frontend then hides those pages and loads no micro-frontend script. The Dockerfile accepts it as a build argument.
- `VITE_DELIVERY_API_BASE_URL`
  Optional. Origin of delivery-service, passed to the micro-frontend as `apiBaseUrl`. Defaults to the resolved API origin, which is correct behind the gateway. The Dockerfile accepts it as a build argument.
- `VITE_DELIVERY_MFE_URL`
  Optional. URL of the micro-frontend module. Defaults to `<delivery API origin>/mfe/delivery/remote.js`. The Dockerfile accepts it as a build argument.
- `VITE_DEFAULT_OLLAMA_MODEL`
  Optional. The model the LLM pages select by default. The Dockerfile sets `hf.co/prism-ml/Bonsai-27B-gguf:Q1_0`.
- `VITE_DOCKER`
  Dev-only flag. When `true`, Vite development mode targets `http://host.docker.internal:4001` instead of `http://localhost:4001`.

Two settings are read by the nginx image when the container starts, so they need no rebuild. `deploy/docker-entrypoint.d/40-app-config.sh` writes them to `/config.js` (sent with `Cache-Control: no-cache`), which `index.html` loads before the bundle; outside the image `public/config.js` leaves them unset:

- `APP_BUG_MODE`
  Optional, default off (`true`/`on`/`yes`/`1` or `false`/`off`/`no`/`0`, any case; anything else stops the container). Training mode for manual-testing classes on a local stack: the app shows a "Training mode" badge and plants defects for students to find. Never on `*.byst.re`.
- `APP_DEPLOYMENT`
  Optional. With `production`, a container started with `APP_BUG_MODE` on exits before nginx starts.

Default behavior by profile:

- local Vite dev: API `http://localhost:4001` (warehouse, payment and notification calls too, unless `VITE_WAREHOUSE_API_BASE_URL`, `VITE_PAYMENT_API_BASE_URL` or `VITE_NOTIFICATION_API_BASE_URL` is set), reset base `${window.location.origin}/reset`
- Dockerized Vite dev: API `http://host.docker.internal:4001` when `VITE_DOCKER=true`
- built Docker/server runtime: API same-origin via `window.location.origin`, reset base `${window.location.origin}/reset` unless overridden

Product image URLs are rendered exactly as provided by the backend. Relative paths like `/images/iphone.png` are supported and preferred for same-origin deployments.

## Static Asset Routing Rule

When this frontend is deployed behind the `awesome-localstack` gateway, the `/images/...` path is owned by the gateway and is used for shared static product images mounted from the stack host.

That means:

- frontend-owned branding assets must not live under `/images/...`
- use a separate public prefix such as `/branding/...` for logos, favicons, and similar frontend-only files
- if a logo works locally from the frontend container but returns `404` behind the gateway, check for a path collision with the gateway’s `/images/...` alias first

Current convention in this repo:

- product/backend-managed images: `/images/...`
- frontend branding assets: `/branding/...`

## Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `./build-multiarch.sh <version>` - Build and push the multi-arch frontend image, for example `./build-multiarch.sh 3.6.2`

## Project Guidelines

This project follows specific guidelines defined in Cursor rules. These rules are located in the `.cursor/rules` directory:

1. `.cursor/rules/project-structure.md`
   - Directory structure
   - Component organization
   - Styling guidelines
   - API integration patterns
   - State management
   - Code style

2. `.cursor/rules/testing.md`
   - Unit and E2E test patterns
   - Test file organization
   - Testing best practices
   - Available test commands

3. `.cursor/rules/environment.md`
   - Development environment setup
   - Backend services configuration
   - Common issues and solutions
   - Development workflow

4. `.cursor/rules/ai-agent.md`
   - AI agent behavior
   - Test execution requirements
   - Change validation process
   - Error handling procedures

## Backend Integration

The frontend expects the awesome-localstack services behind one gateway origin. The backend is
[backend-rs](https://github.com/slawekradzyminski/backend-rs) (1.2.0 in production; port 4001
inside the stack), which serves:
- API Documentation: `/v3/api-docs`
- Swagger UI: `/swagger-ui/index.html` (it also lists the payment, warehouse, notification and delivery service documents)

The gateway splits the frontend's calls by path:

| Paths | Service |
| --- | --- |
| `/api/v1/users/...`, `/api/v1/email`, `/api/v1/qr/create`, `/api/v1/products/...`, `/api/v1/orders/...`, `/api/v1/cart/...`, `/api/v1/traffic/info`, `/api/v1/ws-traffic`, `/api/v1/graphql` | backend |
| `/api/v1/ollama/generate`, `/chat`, `/chat/tools`, `/chat/tools/definitions` | llm-service (the backend keeps its own handlers for stacks without it) |
| shipments, tracking, returns, suppliers, purchase orders, reorder suggestions | warehouse-service |
| payments, admin payments | payment-service |
| webhooks, webhook inboxes, My notifications | notification-service |
| `/api/v1/deliveries...`, `/api/v1/orders/{id}/delivery`, `/mfe/delivery/remote.js` | delivery-service |

## Micro-frontends

The delivery pages are not built in this repository. delivery-service serves two web
components (`awesome-delivery-tracking`, `awesome-delivery-list`) as one ES module at
`/mfe/delivery/remote.js`, which the gateway proxies to the service.
[`RemoteElement`](src/components/microfrontends/RemoteElement.tsx) imports that module at run
time, creates the element and passes `apiBaseUrl` and `getAccessToken`; a
`delivery:unauthorized` event refreshes the session and calls the element's `reload()`, and
`delivery:navigate` becomes a router navigation. When the module cannot be loaded, a notice
takes the element's place and the rest of the app keeps working. The contract is described in
[delivery-service-rs](https://github.com/slawekradzyminski/delivery-service-rs#micro-frontend).

## Password Reset Flow

The frontend now exposes:

- `/forgot-password` – allows anonymous users to request a reset using their username or e-mail. The backend builds the reset link from its own `PASSWORD_RESET_FRONTEND_BASE_URL` setting.
- `/reset` – consumes the token delivered via e-mail and lets the user pick a new password.

For local development you can retrieve reset links in two ways:
1. **`local` profile** – authenticate as an admin, call `DELETE /api/v1/local/email/outbox` before tests to clear it, then inspect `GET /api/v1/local/email/outbox` (default: `http://localhost:4001/api/v1/local/email/outbox`) to grab the latest payload and token. Protected sandbox deployments also require `X-Local-Outbox-Key`, sourced by the E2E suite from `LOCAL_EMAIL_OUTBOX_ACCESS_KEY`.
2. **awesome-localstack** – open Mailpit at [http://localhost:8025](http://localhost:8025) and copy the reset link from the emulated e-mail. This repository's own `docker-compose.yml` has no mail server: its notification-service keeps emails in a local outbox.

After successfully resetting a password the app redirects back to `/login` and displays a toast confirming the update.

## Testing

Run all checks before submitting changes:

```bash
npm run build          # Type-check + Vite production build
npm test               # Vitest suite
npx playwright test    # E2E tests (requires the docker compose gateway on :8081)
```

Before launching Playwright:
1. Run `docker compose up -d` from this repository. The compose stack builds the frontend nginx image and starts backend, warehouse-service, payment-service, notification-service, llm-service, delivery-service, the Ollama mock, and the `8081` gateway (`GATEWAY_PORT` and `OLLAMA_MOCK_PORT` move the host ports for an isolated stack; set `APP_BASE_URL=http://localhost:<GATEWAY_PORT>` for Playwright and the wait scripts).
2. Wait for the stack with `./scripts/wait-for-backend.sh` and `./scripts/wait-for-frontend.sh`.
3. Run `npx playwright test`.

Playwright exercises the full stack (e.g., the Tools tab triggers real streaming tool calls), so deterministic results come from the containerized mock service. Backend API calls go through the same gateway origin as the browser: `http://localhost:8081/api/...`.

CI uses this repository's `docker-compose.yml`. It runs the production images with the digests of awesome-localstack's `lightweight-docker-compose.yml`: `backend-rs` 1.2.0, `warehouse-service-rs`, `payment-service-rs` and `notification-service-rs` 1.1.0, `llm-service-rs` 1.0.0 (it serves `/api/v1/ollama/*`), `delivery-service-rs` 1.0.0 (it serves `/api/v1/deliveries*` and the delivery micro-frontend at `/mfe/delivery/remote.js`), `ollama-mock-rs` 1.2.0 and PostgreSQL 19, and its gateway config is a copy of that stack's `lightweight-app-gateway.conf`. Like the lightweight stack it has no broker. It leaves out the docs container and the gateway's `/images/`, `/branding/` and `/docs/` volumes. `e2e/tests/delivery.spec.ts` and the unmocked test in `e2e/tests/llm.chat.spec.ts` need delivery-service and llm-service. `BACKEND_IMAGE`, `WAREHOUSE_IMAGE`, `PAYMENT_IMAGE`, `NOTIFICATION_IMAGE`, `LLM_IMAGE` and `DELIVERY_IMAGE` override the pins; the OpenAPI snapshots in `openapi/` must match the backend image you test against (`npm run api:check`).

CI caches what depends only on `package-lock.json`: `node_modules` and the Playwright browsers (`actions/cache`), and the `npm ci` layer of the frontend image (Buildx layer cache, scope `frontend-e2e`, written by e2e shard 1). A lockfile change rebuilds all of them.

## Release pipeline

Pushing a `vX.Y.Z` tag runs `.github/workflows/publish-image.yml`:

1. `validate` checks that the commit is on `main` and that the tag matches the project version.
2. `check-prior-verification` reads the git tree of the tagged commit and compares it with
   the trees of the commits behind the last 100 successful `ci.yml` runs (GitHub API,
   `actions: read`). PRs are squash-merged, so the tag commit is new but its tree is the
   tree of the PR head that passed CI (when the branch was up to date with `main`), or
   of the `main` push whose run has already finished.
3. When a matching run exists, `verify` (unit tests and build) and the sharded `e2e-tests`
   are skipped and the run summary links the CI run that verified the tree.
   Otherwise they run as before. Manual (`workflow_dispatch`) prereleases always run them,
   and any API error falls back to the full verification. A failed or cancelled
   verification job still blocks the release.
4. `publish` builds the amd64 runtime image, smoke-tests `/` and `/login` on both paths
   (CI only builds the image with E2E build arguments), then pushes the multi-platform image.

A tag whose tree already passed `ci.yml` publishes in about 4 minutes instead of 9.

The release does not reuse an image from the PR: CI builds the image with E2E build
arguments and never pushes it, and the published image carries the
release commit in its labels.

## Commerce transport

The signed-in **Shop API** selector switches products, carts, orders, and admin
inventory between REST and GraphQL. REST is the default; switching reloads the
page and clears cached data. See [the storefront guide](docs/GRAPHQL_STOREFRONT.md)
for scope, authentication behavior, and verification commands.
