// Fictional businesses on the reserved .example domain.
const northgateApi = {
  openapi: '3.1.0',
  info: { title: 'Northgate Freight API', version: '2.4.0' },
  servers: [{ url: 'https://api.northgate.example/v2' }],
  paths: {
    '/quotes': {
      post: {
        operationId: 'createQuote',
        description: 'Price an LTL or truckload move between two US ZIP codes. Does not book it.',
        requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/QuoteRequest' } } } },
        responses: {
          201: { description: 'Quote', content: { 'application/json': { schema: { $ref: '#/components/schemas/Quote' } } } },
          422: { description: 'A ZIP code is outside the service area' },
        },
      },
    },
    '/shipments': {
      get: {
        summary: 'List',
        parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/shipments/{id}': {
      delete: {
        summary: 'Cancel',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 204: { description: 'Cancelled' } },
      },
    },
  },
  components: {
    schemas: {
      QuoteRequest: { type: 'object', required: ['from', 'to', 'pounds'], properties: { from: { type: 'string' }, to: { type: 'string' }, pounds: { type: 'number' } } },
      Quote: { type: 'object', properties: { id: { type: 'string' }, usd: { type: 'number' }, expires: { type: 'string', format: 'date-time' } } },
    },
  },
}

export const SAMPLES = [
  {
    id: 'northgate',
    name: 'Northgate Freight',
    about: 'Shipping API',
    files: [
      { name: 'openapi.json', kind: 'openapi', text: `${JSON.stringify(northgateApi, null, 2)}\n` },
      { name: 'llms.txt', kind: 'llms', text: `# Northgate Freight

Northgate moves LTL and truckload freight across the lower 48 states.

## Developers

- [API reference](https://developers.northgate.example/reference)
- https://developers.northgate.example/webhooks
- [Rate limits](/docs/rate-limits): Requests per minute for each plan

## Company

- [Service area](https://www.northgate.example/service-area): States and ZIP codes we cover
- [Claims](https://www.northgate.example/claims)
` },
      { name: 'index.html', kind: 'html', text: `<!doctype html>
<html lang="en">
<head>
  <title>Northgate Freight | LTL and truckload shipping</title>
  <link rel="canonical" href="https://www.northgate.example/">
</head>
<body>
  <nav>
    <a href="/"><img src="/logo.svg"></a>
    <a href="/pricing">Pricing</a>
  </nav>
  <main>
    <h1>Freight that shows up when we said it would</h1>
    <p>Northgate picks up LTL and truckload freight in 48 states.
      Get a price in under a minute, book online, and follow every
      stop from the dock to the door. Drivers scan at each handoff.</p>
    <form action="/track" method="get">
      <input name="pro_number" placeholder="PRO number">
      <button>Track shipment</button>
    </form>
  </main>
</body>
</html>
` },
    ],
  },
  {
    id: 'fernhill',
    name: 'Fernhill Dental',
    about: 'Local clinic',
    files: [
      { name: 'index.html', kind: 'html', text: `<!doctype html>
<html>
<head>
  <title>Fernhill Dental</title>
  <script src="/static/app.js" defer></script>
</head>
<body>
  <div id="root"></div>
  <form action="/appointments/book" method="post">
    <input name="full_name" placeholder="Full name">
    <input name="phone" type="tel" placeholder="Phone">
    <select name="visit_reason"></select>
    <button><svg viewBox="0 0 16 16"><path d="M3 8h10"/></svg></button>
  </form>
</body>
</html>
` },
      { name: 'llms.txt', kind: 'llms', text: `Welcome to Fernhill Dental!

We are accepting new patients in Austin, Texas.
Call the front desk or visit our website to book a cleaning.

- https://www.fernhilldental.example/book
- https://www.fernhilldental.example/insurance
` },
    ],
  },
  {
    id: 'halyard',
    name: 'Halyard',
    about: 'Developer docs',
    files: [
      { name: 'llms.txt', kind: 'llms', text: `# Halyard

> Hosted release notes for software teams. Publish from CI, read as HTML, Markdown or JSON.

## Docs

- [Quickstart](https://halyard.example/docs/quickstart.md): Publish a first release note from the command line
- [Release format](https://halyard.example/docs/format.md): Fields, limits and Markdown support
- [Webhooks](https://halyard.example/docs/webhooks.md): Events sent when a release is published or withdrawn

## API

- [OpenAPI](https://halyard.example/openapi.yaml): Typed contract for every endpoint
- [MCP server](https://halyard.example/mcp): Read and draft releases from an agent

## When to use Halyard

- Use it to find out what changed in a product between two versions.
- Do not use it for incident status. Publishing always needs a person to approve.
` },
      { name: 'openapi.yaml', kind: 'openapi', text: `openapi: 3.1.0
info:
  title: Halyard API
  version: 1.8.0
  description: Read and publish release notes for software products.
servers:
  - url: https://api.halyard.example/v1
security:
  - token: []
paths:
  /releases:
    get:
      operationId: listReleases
      description: List published releases for one product, newest first.
      security: []
      parameters:
        - name: product
          in: query
          required: true
          description: Product slug, for example "halyard-cli"
          schema:
            type: string
      responses:
        "200":
          description: Releases
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/Release"
        "404":
          description: No product has that slug
    post:
      operationId: draftRelease
      description: Create a draft. A person must approve it before it is public.
      responses:
        "201":
          description: Draft
components:
  securitySchemes:
    token:
      type: http
      scheme: bearer
  schemas:
    Release:
      type: object
      properties:
        version:
          type: string
        notes:
          type: string
` },
    ],
  },
]
