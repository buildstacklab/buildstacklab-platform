# BuildStackLab TypeScript SDK (`@buildstacklab/sdk`)

Generated from [`openapi/openapi.yaml`](../../openapi/openapi.yaml) via [`openapi/generator-config.yaml`](../../openapi/generator-config.yaml) using `@openapitools/openapi-generator-cli` (`typescript-fetch`).

## Usage

### Frontend (same-origin / Vite proxy)

`src/services/api.ts` constructs a shared SDK instance targeting `""` (proxied to `:8080` by Vite/Nginx) with dynamic `localStorage` Bearer token injection:

```ts
import { createBuildStackClient } from './sdk';

export const sdk = createBuildStackClient({
  baseUrl: '',
  token: () => localStorage.getItem('buildstacklab_token'),
});
```

### Node.js / CLI / External Consumers

Works anywhere `fetch` is available (Node 18+, Bun, Deno, workers, integration scripts):

```ts
import { createBuildStackClient } from './src/sdk';

const client = createBuildStackClient({
  baseUrl: 'http://localhost:8080',
  token: process.env.BUILDSTACKLAB_TOKEN,
});

const courses = await client.courses.getAllCourses();
const sdkProblems = await client.courses.getCourseProblems({
  id: courses[0].id!,
  track: 'SDK',
});
```

## Regenerating Spec & SDK

When backend Spring Boot controllers or DTOs change:

```bash
# 1. Export fresh OpenAPI 3.0.1 YAML from running backend (:8080)
npm run sdk:export

# 2. Regenerate typed TypeScript Fetch models & controller clients
npm run sdk:generate
```
