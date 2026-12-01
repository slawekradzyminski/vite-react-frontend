# AGENTS

This section points other automation or human teammates to the right document for each environment.

## Local iteration (host processes)

- [`LOCAL_DEVELOPMENT.md`](./LOCAL_DEVELOPMENT.md) – explains how to run the frontend via `npm run dev` next to backend-rs (with a PostgreSQL container) and the deterministic ollama-mock-rs, plus the optional warehouse, payment, notification and delivery services, and how to run Vitest/Playwright.

## Full dockerised stack

- [`docker-compose.yml`](./docker-compose.yml) – CI and Playwright stack for this frontend. It builds the production frontend nginx image, starts backend-rs, warehouse-service, payment-service, notification-service, llm-service, delivery-service and the Ollama mock (the images and digests of awesome-localstack's `lightweight-docker-compose.yml`), then exposes everything through an nginx gateway on `http://localhost:8081` (a copy of its `lightweight-app-gateway.conf`). When awesome-localstack bumps a pin, copy it here.
- [`awesome-localstack/README.md`](../awesome-localstack/README.md) – main reference describing every docker-compose profile (full stack, lightweight, server, course compatibility) and the production topology, where llm-service serves `/api/v1/ollama/*` and delivery-service serves `/api/v1/deliveries*` and `/mfe/delivery/remote.js`.

## Deployment asset rule

- In `awesome-localstack`, the gateway owns `/images/...` and serves that path directly from its own mounted volume.
- Do not place frontend-only branding assets under `/images/...` if they must work behind the gateway.
- Use a separate public prefix such as `/branding/...` for frontend logos, favicons, and similar files.
- If deployed branding assets 404 while they exist in the frontend image, inspect the gateway config before changing Vite or nginx in this repo.

## Test IDs

- Give every button, link, form control, form, and `role="alert"`/`role="status"` element a kebab-case `data-testid` prefixed with its feature, for example `inventory-apply-adjustment` or `mfa-recovery-copy`.
- Suffix repeated list items with a stable key, for example `inventory-movement-${movement.id}`.
- [`src/test/testIdCoverage.test.ts`](./src/test/testIdCoverage.test.ts) fails when one is missing. Components that spread props or render through `asChild` pass the caller's ID through and are skipped.

## Backend API contract

- There are four OpenAPI snapshots. Never edit a snapshot or its generated types by hand.
  - [`openapi/backend-api-docs.json`](./openapi/backend-api-docs.json) is the document of the backend image pinned in `docker-compose.yml`; `src/types/generated/backend-api.ts` is generated from it.
  - [`openapi/warehouse-api-docs.json`](./openapi/warehouse-api-docs.json) is the document of warehouse-service (shipments, tracking, returns, suppliers, purchase orders, reorder suggestions); `src/types/generated/warehouse-api.ts` is generated from it. The gateway exposes it at `/warehouse/v3/api-docs`. A build with `VITE_WAREHOUSE_ENABLED=false` hides its screens.
  - [`openapi/payment-api-docs.json`](./openapi/payment-api-docs.json) is the document of payment-service (card payments, 3-D Secure, admin payment list); `src/types/generated/payment-api.ts` is generated from it. The gateway exposes it at `/payment/v3/api-docs`. A build with `VITE_PAYMENT_ENABLED=false` hides its screens.
  - [`openapi/notification-api-docs.json`](./openapi/notification-api-docs.json) is the document of notification-service (webhooks, webhook inboxes, admin webhook list, commerce emails); `src/types/generated/notification-api.ts` is generated from it. The gateway exposes it at `/notification/v3/api-docs`.
- When you bump the backend pin, start the stack and run `npm run api:snapshot`; for warehouse-service run `npm run api:snapshot:warehouse`, for payment-service `npm run api:snapshot:payment`, for notification-service `npm run api:snapshot:notification`. Then fix every error `npm run typecheck` reports. `npm run api:generate` regenerates all four type files. CI fails the E2E job when the pinned backend no longer matches the snapshot (`npm run api:check`) and the unit job when a generated type file is stale. `npm run api:check:warehouse`, `npm run api:check:payment` and `npm run api:check:notification` compare a running warehouse-service, payment-service and notification-service the same way.
- Take warehouse aliases in [`src/types/commerce.ts`](./src/types/commerce.ts) from `generated/warehouse-api`, payment aliases in [`src/types/payment.ts`](./src/types/payment.ts) from `generated/payment-api`, webhook aliases in `src/types/commerce.ts` and commerce email aliases in [`src/types/notification.ts`](./src/types/notification.ts) from `generated/notification-api`, everything else from `generated/backend-api`. Warehouse calls in `src/lib/api.ts` go through the warehouse axios instance (`VITE_WAREHOUSE_API_BASE_URL`) payment calls through the payment instance (`VITE_PAYMENT_API_BASE_URL`) and webhook and notification calls through the notification instance (`VITE_NOTIFICATION_API_BASE_URL`); all default to the API base URL and share the auth and token-refresh interceptors.
- [`src/types/apiContract.test.ts`](./src/types/apiContract.test.ts) checks the hand-written types in `src/types` against the snapshots at compile time. Add a mapping there when you add an API type.
- Playwright mocks serve bodies through [`e2e/mocks/backendContract.ts`](./e2e/mocks/backendContract.ts), so a mock cannot invent fields the backend does not send; warehouse, payment and notification-service mocks use `warehouseContract.ts`, `fulfillWithPaymentSchema` and `notificationContract.ts`. Type new mocks the same way.

## Micro-frontends

- The delivery screens (`/orders/:id/delivery`, `/deliveries`) are not built here: delivery-service serves two custom elements at `/mfe/delivery/remote.js` ([delivery-service-rs](https://github.com/slawekradzyminski/delivery-service-rs), `mfe/`). [`RemoteElement`](./src/components/microfrontends/RemoteElement.tsx) loads that module at run time, creates the element and passes `apiBaseUrl` and `getAccessToken`; on `delivery:unauthorized` it refreshes the session (`refreshSession` in `src/lib/api.ts`) and calls the element's `reload()`, and `delivery:navigate` becomes a router navigation. When the module cannot be loaded the page shows a notice and the rest of the app is unaffected.
- `VITE_DELIVERY_ENABLED=false` hides the screens; `VITE_DELIVERY_API_BASE_URL` and `VITE_DELIVERY_MFE_URL` point at a directly running delivery-service (both default to the API origin).
- The elements render in an open shadow root with their own `data-testid`s (`delivery-*`); Playwright locators reach them, Testing Library queries on the shell do not.

## LLM implementation notes

- [`docs/function-calling-flow.md`](./docs/function-calling-flow.md) – diagrams the message flow for chat, generate, and tool calling, which helps when triaging SSE events or tool payloads.

## Mutation-testing feedback

- Run `npm test` first, then `npm run test:mutation` after changing runtime URLs and flags (API, warehouse, payment and notification base URLs, warehouse and payment flags), SSE behavior, the API client and token refresh on any axios instance, auth storage, role checks, route protection, or their tests.
- Stryker runs incrementally and keeps its state in `reports/stryker-incremental.json`, so repeat runs only re-test changed code and tests. Run `npx stryker run --force` for a full baseline.
- Treat `NoCoverage` as a reachability gap and `Survived` as an assertion gap. For each meaningful survivor, add a test that passes on the original code and fails on that mutant.
- Prioritize authentication and token-refresh invariants, redirect safety, and lossless stream parsing. Do not add brittle implementation-detail assertions solely to increase the score.
- The initial score is advisory. On pull requests, reject new meaningful survivors in changed high-risk code; keep broader mutation-score trend checks outside the fast test loop.
