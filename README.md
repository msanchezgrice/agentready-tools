# @agentready/cli

Command-line client and developer page for **AgentReady.me — agent journey audits and verified fixes**. `scan` and `report` have no dependencies and call only AgentReady's current public, unauthenticated scan and opted-in report surfaces. npm registry publication is still pending.

## Try from this repository

```sh
node bin/agentready.mjs scan example.com
node bin/agentready.mjs scan example.com --json --no-browser
node bin/agentready.mjs scan example.com --publish-report
node bin/agentready.mjs report opaque-report-id --json
```

After npm publication, the intended interface is:

```sh
npx @agentready/cli scan example.com
npx @agentready/cli scan example.com --json --no-browser
```

## Check a file offline

`validate` scores one llms.txt, OpenAPI (JSON or YAML) or HTML file and sends nothing over the network.

```sh
node bin/agentready.mjs validate public/llms.txt
node bin/agentready.mjs validate openapi.yaml --min 80      # exit 1 below 80, for CI
node bin/agentready.mjs validate index.html --fix > fixed.html
cat llms.txt | node bin/agentready.mjs validate - --json
```

YAML input needs `npm install` first. The score covers one file. It is separate from the hosted 0-100 site scan and is not a certification.

## Developer page

`site/` is a single-page validator that uses the same checks as the CLI.

```sh
npm install
npm test
npm run build     # writes one self-contained dist/index.html
npm start         # http://127.0.0.1:4173
```

The build inlines its styles, script and font, so the file can be hosted at any path. It makes no network requests. The live site at agentready.me is built from a separate private codebase, and nothing here deploys to it.

The Recursive typeface is used under the SIL Open Font License (`site/fonts/OFL.txt`).

## Privacy and authority boundary

`scan` calls `POST /api/v1/scan`; `--no-browser` sets `includePlaywright: false`. Scans remain private to the caller unless `--publish-report` explicitly creates an unlisted report. `report` calls `GET /api/v1/report?id=...`. Add `--json` for machine-readable output. Set `AGENTREADY_BASE_URL` to point at a self-hosted or preview deployment.

Published reports contain public scan evidence, expire after 30 days, and retain at most 12 observations. These endpoints do not grant access to private projects, repository credentials, billing, or delegated write actions. Future protected resources may add narrowly scoped authorization.

## Use the hosted MCP server instead

Agents that support Streamable HTTP can connect directly to:

```text
https://www.agentready.me/api/mcp
```

Claude Code setup:

```sh
claude mcp add --transport http agentready https://www.agentready.me/api/mcp
```

The public MCP tools are `scan_url`, `get_fix_pack`, `verify_fixes`, `get_public_report`, `check_crawler_access`, `audit_openapi_readiness`, and `validate_a2a_agent_card`. The normal loop is scan (the response already includes Fix Pack v2) → select fixes → implement with repository-specific review → deploy → verify the same stable finding IDs. Calling `get_fix_pack` immediately after `scan_url` would perform another scan. Missing verification coverage remains unobservable.

## Publication status

This is the narrow public companion repository. It contains only the public CLI, the validator page and the AgentReady audit skill. The private application, account, analytics, and billing code are excluded. npm registry publication is still pending verified `@agentready` scope access.
