# Employee + Payroll Playwright API Automation Framework

A self-contained learning project showing how two business entities — **Employee** and **Payroll** — can share one authentication framework.

> **Important:** Every endpoint, field, sample record, credential, scope, status expectation, and business rule in this project is fictional and exists only for learning. It is not a real Employee or Payroll API specification. Replace the sample contracts with your application's OpenAPI/Swagger or Postman contract before using this pattern at work.

## 1. Architecture

```text
                    TEST LAYER
          employee.spec.ts | payroll.spec.ts
                     |
              SERVICE LAYER
          EmployeeAPI | PayrollAPI
                     |
        AUTHENTICATED API CLIENT
         adds Authorization: Bearer
                     |
                TOKEN MANAGER
          caches / reuses access token
                     |
                  AUTH API
             requests access token
                     |
       MOCK AUTHORIZATION SERVER
              POST /oauth/token

EmployeeAPI and PayrollAPI share the same design and authentication components.
The mock API server also exposes the sample business endpoints.
```

## 2. Project structure

```text
OAuth-api-pw-framework/
├── .github/workflows/
│   └── playwright-api-tests.yml    # CI: lint, typecheck, tests, Allure, Executive Dashboard & Pages
├── api/
│   ├── auth.api.ts                 # Calls the token endpoint
│   ├── employee.api.ts             # Employee-specific CRUD endpoint methods
│   └── payroll.api.ts              # Payroll-specific CRUD & filter endpoint methods
├── clients/
│   └── authenticated-api.client.ts # Adds bearer token and makes API calls (GET/POST/PUT/PATCH/DELETE)
├── config/
│   └── env.ts                      # Auto-loads .env via dotenv and fails fast for non-local URLs
├── design-doc/
│   └── Automation TSD.docx         # High-Level & Low-Level Technical System Design
├── fixtures/
│   └── api.fixture.ts              # Builds and provides worker-scoped framework objects to tests
├── mock-server/
│   └── server.js                   # Local sample Authorization Server + CRUD API Server
├── schemas/
│   ├── auth.schema.ts              # Ajv JSON Schema for OAuth token responses
│   ├── common.schema.ts            # Ajv JSON Schema for standard error responses
│   ├── employee.schema.ts          # Ajv JSON Schemas for Employee single & list responses
│   └── payroll.schema.ts           # Ajv JSON Schemas for Payroll single & list responses
├── scripts/
│   └── build-dashboard.js          # Builds GitHub Pages Executive Test Automation Trends Dashboard
├── tests/
│   ├── authentication.spec.ts      # Token caching, invalidation, auth, env & schema tests (8)
│   ├── e2e-workflow.spec.ts        # Cross-domain parallel Employee + Payroll E2E workflows (3)
│   ├── employee.spec.ts            # Employee CRUD + negative API tests (13)
│   └── payroll.spec.ts             # Payroll CRUD, filtering + negative API tests (18)
├── types/
│   ├── auth.types.ts               # Authentication TypeScript types
│   ├── employee.types.ts           # Employee request/response types
│   └── payroll.types.ts            # Payroll request/response types
├── utils/
│   ├── schema-validator.ts         # Cached Ajv JSON Schema validator helper
│   ├── test-data.factory.ts        # Collision-free Employee & Payroll test data builders
│   └── token-manager.ts            # Token cache, expiry buffer, and in-flight dedup
├── .env.example
├── .gitignore
├── .prettierignore
├── .prettierrc.json
├── eslint.config.mjs
├── package.json
├── playwright.config.ts
└── tsconfig.json
```

### What each layer does

| Layer / file | Responsibility |
|---|---|
| `tests/` | Contains business-focused CRUD, negative, and auth test scenarios with runtime schema assertions. |
| `api/employee.api.ts` | Knows Employee endpoint paths and CRUD operations. |
| `api/payroll.api.ts` | Knows Payroll endpoint paths, filtering, and CRUD operations. |
| `clients/authenticated-api.client.ts` | Adds the access token to `GET`, `POST`, `PUT`, `PATCH`, and `DELETE` requests. Shared by both services. |
| `utils/token-manager.ts` | Requests a token when needed, deduplicates concurrent fetches, and reuses it while valid. |
| `utils/schema-validator.ts` | Validates API JSON responses at runtime using cached Ajv validators. |
| `schemas/` | Typed Ajv JSON Schemas (`JSONSchemaType<T>`) for Auth, Employee, Payroll, and error payloads. |
| `api/auth.api.ts` | Sends the OAuth token request. |
| `fixtures/api.fixture.ts` | Creates one shared **worker-scoped** token manager and authenticated client per Playwright worker, then injects Employee and Payroll services. |
| `types/` | Defines sample request and response shapes. |
| `mock-server/` | Provides local in-memory endpoints with monotonic IDs so the learning project runs without an external system. |

## 3. Sample endpoint contract

These are invented teaching endpoints, not real endpoints.

| Method | Placeholder endpoint | Purpose | Sample success |
|---|---|---|---|
| GET | `/health` | Health check used by Playwright `webServer` | `200` |
| POST | `/oauth/token` | Request access token | `200` |
| GET | `/api/employees` | List employees | `200` |
| GET | `/api/employees/{id}` | Get one employee | `200` |
| POST | `/api/employees` | Create employee | `201` |
| PUT | `/api/employees/{id}` | Replace employee | `200` |
| PATCH | `/api/employees/{id}` | Partially update employee | `200` |
| DELETE | `/api/employees/{id}` | Delete employee | `204` |
| GET | `/api/payroll` | List payroll records (supports `?employeeId={id}`) | `200` |
| GET | `/api/payroll/{id}` | Get one payroll record | `200` |
| POST | `/api/payroll` | Create payroll record | `201` |
| PUT | `/api/payroll/{id}` | Replace payroll record | `200` |
| PATCH | `/api/payroll/{id}` | Partially update payroll record | `200` |
| DELETE | `/api/payroll/{id}` | Delete payroll record | `204` |

### Sample Employee response

```json
{
  "id": 1001,
  "firstName": "Asha",
  "lastName": "Rao",
  "email": "asha.rao@example.test",
  "department": "Engineering",
  "status": "ACTIVE"
}
```

### Sample Payroll response

```json
{
  "id": 5001,
  "employeeId": 1001,
  "payPeriod": "2026-11",
  "grossPay": 6000,
  "deductions": 900,
  "netPay": 5100,
  "currency": "USD"
}
```

The sample Payroll endpoint checks that the referenced employee exists and calculates `netPay = grossPay - deductions`. This is only a sample business rule.

## 4. How the shared framework works

1. A test asks for `employeeAPI` or `payrollAPI`.
2. The fixture constructs the `AuthAPI`, `TokenManager`, and `AuthenticatedAPIClient`.
3. The service class receives the shared authenticated client.
4. The service method calls the client with its endpoint path.
5. The client asks `TokenManager` for an access token.
6. `TokenManager` asks `AuthAPI` for a token if no valid cached token exists.
7. The client sends the business API request with `Authorization: Bearer <token>`.
8. The relevant service returns the API response to the test.

**Important design point:** Employee and Payroll have separate service classes because their business endpoints differ. They do not need separate token managers or separate authentication implementations when they use the same client identity, scope, audience, and environment.

## 5. Run the project

Requirements:
- Node.js 20 or later recommended
- npm

Install dependencies:

```bash
npm install
npx playwright install
```

Run all tests:

```bash
npm test
```

Run only Employee tests:

```bash
npx playwright test tests/employee.spec.ts
```

Run only Payroll tests:

```bash
npx playwright test tests/payroll.spec.ts
```

Run the TypeScript type check, linter, and formatter:

```bash
npm run lint
npm run typecheck
npm run format:check
```

Run tests and automatically generate + open the Allure report:

```bash
npm run test:allure
```

Build the Executive Trends Dashboard locally (after running `npm test`):

```bash
npm run dashboard:build
```

Playwright starts the local mock server automatically through the `webServer` setting in `playwright.config.ts`.

To start the mock server manually in a separate terminal:

```bash
npm run mock:server
```

Then visit `http://127.0.0.1:4010/health` to see its health response. If you start it manually, Playwright can reuse it locally.

## 6. Important learning notes and production cautions

- The mock Authorization Server returns a fixed sample token. It is not a secure OAuth implementation.
- The token request uses form fields for `client_id` and `client_secret`. Real providers may require HTTP Basic client authentication or another documented method.
- The example uses OAuth 2.0 Client Credentials, which is intended for service-to-service access. It is not an end-user login flow.
- The example's 401 retry is deliberately simple. In a production framework, make token invalidation safe under concurrency and retry only when the API's authentication contract supports it.
- Do not automatically retry non-idempotent operations such as POST without a safe idempotency strategy.
- The fixture creates one shared **worker-scoped** `TokenManager` and one shared `AuthenticatedAPIClient` per Playwright worker (`fullyParallel: true`, `workers: 4`). Both `EmployeeAPI` and `PayrollAPI` receive that same client. The sample uses separate underlying request contexts for token acquisition and business API calls, but they share the same token manager.
- The local mock server keeps created data in memory using monotonic ID counters (`nextEmployeeId`, `nextPayrollId`) so deleted IDs are never recycled across parallel workers. Restarting the server resets the sample data.
- Do not commit real credentials. Use environment variables or a CI secret store.
- Do not use this mock server as a substitute for testing your real API contract, security controls, or authorization rules.

## 7. Suggested next exercises

1. Harden `401` retry logic to guard `TokenManager.invalidateToken(staleToken)` against concurrency races and restrict auto-retries to idempotent methods (`GET`, `PUT`, `DELETE`).
2. Support HTTP Basic client authentication (`Authorization: Basic ...`) in `api/auth.api.ts` alongside form-encoded client credentials.
3. Extend `AuthenticatedAPIClient` with optional `{ params, headers, timeout }` request options.
4. Add role/scope checks after defining an authorization contract.
5. Add a nightly `schedule` cron trigger in `.github/workflows/playwright-api-tests.yml` for daily trend tracking.

## 8. Where to adapt this to a real application

When you receive actual API specifications, update:
- Endpoint paths and HTTP methods in `api/employee.api.ts` and `api/payroll.api.ts`.
- Request/response interfaces in `types/`.
- Authentication URL, grant type, client authentication method, scopes, and token fields in `api/auth.api.ts` and `types/auth.types.ts`.
- Base URL and credentials in environment/CI configuration.
- Assertions and expected status codes in `tests/` to match the documented API contract.

Keep the shared architecture; replace the fictional contracts.
