import test from 'node:test'
import assert from 'node:assert/strict'
import * as yaml from 'yaml'
import { CHECKS, detectKind, validate, buildFix, addedLines } from '../src/validator.mjs'
import { SAMPLES } from '../src/samples.mjs'

const status = (report, id) => report.checks.find((check) => check.id === id)?.status
const run = (text, kind) => validate(text, { kind, yaml })

const GOOD_LLMS = `# Halyard

> Release notes hosting for software teams.

## Docs

- [Quickstart](https://halyard.example/docs/quickstart.md): Publish a first release note
- [OpenAPI](https://halyard.example/openapi.json): Typed contract for every endpoint

## When to use Halyard

- Use it to publish or read release notes.
`

test('check weights total 100 for every format', () => {
  for (const [kind, checks] of Object.entries(CHECKS)) {
    assert.equal(checks.reduce((sum, check) => sum + check.weight, 0), 100, kind)
    assert.equal(new Set(checks.map((check) => check.id)).size, checks.length, kind)
  }
})

test('detects the format of pasted text', () => {
  assert.equal(detectKind(GOOD_LLMS), 'llms')
  assert.equal(detectKind('{"openapi":"3.1.0"}'), 'openapi')
  assert.equal(detectKind('# comment\nopenapi: 3.1.0\ninfo:\n  title: x'), 'openapi')
  assert.equal(detectKind('  <!doctype html><html></html>'), 'html')
  assert.equal(detectKind('<form><input></form>'), 'html')
})

test('empty input returns no score rather than zero', () => {
  assert.equal(run('  \n ', 'llms').score, null)
})

test('a complete llms.txt scores 100', () => {
  const report = run(GOOD_LLMS)
  assert.equal(report.kind, 'llms')
  assert.deepEqual(report.checks.filter((check) => check.status !== 'pass'), [])
  assert.equal(report.score, 100)
})

test('llms.txt reports missing title, summary and bare links with line numbers', () => {
  const report = run('Acme\n\n## Docs\n\n- https://acme.example/docs\n- [API](/api)\n')
  assert.equal(status(report, 'title'), 'fail')
  assert.equal(status(report, 'summary'), 'fail')
  const entries = report.checks.find((check) => check.id === 'entries')
  assert.equal(entries.status, 'warn')
  assert.deepEqual(entries.lines, [5])
  assert.deepEqual(report.checks.find((check) => check.id === 'absolute').lines, [6])
})

test('headings and links inside code fences are ignored', () => {
  const report = run('```\n# Not a title\n- [x](https://x.example)\n```\n', 'llms')
  assert.equal(status(report, 'title'), 'fail')
  assert.equal(status(report, 'sections'), 'fail')
})

test('TODO filler never earns credit', () => {
  const report = run('# Acme\n\n> TODO: describe\n\n## Docs\n\n- [OpenAPI](https://a.example/openapi.json): TODO: describe\n')
  assert.equal(status(report, 'summary'), 'fail')
  assert.equal(status(report, 'machine'), 'fail')
  assert.equal(status(report, 'notes'), 'fail')
  assert.notEqual(status(report, 'placeholder'), 'pass')
})

const spec = (over = {}) => ({
  openapi: '3.1.0',
  info: { title: 'Acme', version: '1', description: 'Create and read parcels.' },
  servers: [{ url: 'https://api.acme.example' }],
  security: [{ key: [] }],
  paths: { '/parcels/{id}': { get: {
    operationId: 'getParcel', description: 'Read one parcel by id.',
    parameters: [{ name: 'id', in: 'path', required: true, description: 'Parcel id', schema: { type: 'string' } }],
    responses: { 200: { description: 'ok', content: { 'application/json': { schema: { type: 'object' } } } }, 404: { description: 'Unknown id' } },
  } } },
  components: { securitySchemes: { key: { type: 'apiKey', in: 'header', name: 'x-key' } } },
  ...over,
})

test('a complete OpenAPI document scores 100 as JSON and as YAML', () => {
  assert.equal(run(JSON.stringify(spec(), null, 2)).score, 100)
  assert.equal(run(yaml.stringify(spec())).score, 100)
})

test('OpenAPI flags missing and duplicate operationIds and undocumented errors', () => {
  const op = { responses: { 200: { description: 'ok' } } }
  const text = JSON.stringify(spec({ paths: { '/a': { get: { ...op, operationId: 'x' }, post: { ...op, operationId: 'x' } }, '/b': { delete: op } } }), null, 2)
  const report = run(text)
  const ids = report.checks.find((check) => check.id === 'operation-id')
  assert.equal(ids.status, 'fail')
  assert.match(text.split('\n')[ids.lines.at(-1) - 1], /"delete"/)
  assert.equal(status(report, 'errors'), 'fail')
  assert.equal(status(report, 'results'), 'fail')
})

test('shared path parameters and local refs are resolved', () => {
  const doc = spec()
  const path = doc.paths['/parcels/{id}']
  path.parameters = [{ $ref: '#/components/parameters/Id' }]
  delete path.get.parameters
  doc.components.parameters = { Id: { name: 'id', in: 'path', required: true, schema: { type: 'string' } } }
  assert.equal(status(run(JSON.stringify(doc)), 'parameters'), 'fail')
  doc.components.parameters.Id.description = 'Parcel id'
  assert.equal(status(run(JSON.stringify(doc)), 'parameters'), 'pass')
})

test('self-referencing refs do not hang', () => {
  const doc = spec()
  doc.components.parameters = { Id: { $ref: '#/components/parameters/Id' } }
  doc.paths['/parcels/{id}'].get.parameters = [{ $ref: '#/components/parameters/Id' }]
  assert.ok(run(JSON.stringify(doc)).score < 100)
})

test('broken or wrongly shaped OpenAPI yields a readable error, not a throw', () => {
  const broken = run('{"openapi": "3.1.0",', 'openapi')
  assert.equal(broken.score, 0)
  assert.ok(broken.error)
  assert.equal(buildFix('{"openapi": "3.1.0",', { kind: 'openapi', yaml }), null)
  for (const text of ['[]', 'null', '"hi"', '{"openapi":"3.1.0","paths":[1,null]}', '{"openapi":3,"info":4,"servers":5,"paths":{"/a":null,"/b":{"get":7}},"components":8}']) {
    assert.doesNotThrow(() => { run(text, 'openapi'); buildFix(text, { kind: 'openapi', yaml }) }, text)
  }
})

test('YAML without a parser explains itself', () => {
  assert.match(validate('openapi: 3.1.0\n', { kind: 'openapi' }).error, /YAML/)
})

const GOOD_HTML = `<!doctype html>
<html lang="en"><head>
<title>Acme parcels</title>
<meta name="description" content="Track a parcel or book a pickup.">
<link rel="canonical" href="https://acme.example/">
<link rel="service-desc" href="/openapi.json">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","url":"https://acme.example/","potentialAction":{"@type":"SearchAction","target":"https://acme.example/track?q={q}"}}</script>
</head><body><main><h1>Track a parcel</h1>
<p>${'Acme collects and delivers parcels in all fifty states, six days a week. '.repeat(4)}</p>
<form action="/track"><label for="q">Tracking number</label><input id="q" name="q"><button>Track</button></form>
</main></body></html>`

test('a complete HTML page scores 100', () => {
  const report = run(GOOD_HTML)
  assert.deepEqual(report.checks.filter((check) => check.status !== 'pass'), [])
  assert.equal(report.score, 100)
})

test('HTML flags unlabeled fields, nameless buttons and app shells', () => {
  const report = run('<html><body><div id="root"></div>\n<input name="email" placeholder="Email">\n<button><svg></svg></button><script>var a = "<label for=email>"</script></body></html>')
  assert.deepEqual(report.checks.find((check) => check.id === 'labels').lines, [2])
  assert.deepEqual(report.checks.find((check) => check.id === 'names').lines, [3])
  assert.equal(status(report, 'text'), 'fail')
  assert.equal(status(report, 'action'), 'fail')
})

test('wrapped labels, aria-label and image alt count as names; hidden inputs are skipped', () => {
  const report = run('<main><label>Email <input name="e"></label><input aria-label="Zip"><input type="hidden" name="t"><a href="/"><img alt="Home" src="h.png"></a></main>')
  assert.equal(status(report, 'labels'), 'pass')
  assert.equal(status(report, 'names'), 'pass')
})

test('checks that do not apply leave the score alone', () => {
  const report = run(GOOD_HTML.replace(/<form[\s\S]*<\/form>/, ''))
  assert.equal(status(report, 'labels'), 'na')
  assert.equal(report.score, 100)
})

test('invalid JSON-LD fails and malformed markup never throws', () => {
  assert.equal(status(run('<html><script type="application/ld+json">{oops}</script></html>'), 'jsonld'), 'fail')
  for (const text of ['<', '<a', '<!--', '<script>', '<input value="', '</', '<p <b>', '< 3 && 4 >']) {
    assert.doesNotThrow(() => { run(text, 'html'); buildFix(text, { kind: 'html', yaml }) }, text)
  }
})

test('fix derives operationIds and leaves unknown facts as TODO', () => {
  const doc = spec({ paths: { '/parcels/{id}': { get: { responses: { 200: { description: 'ok' } } } } } })
  const fix = buildFix(JSON.stringify(doc), { yaml })
  const fixed = JSON.parse(fix.content)
  assert.equal(fixed.paths['/parcels/{id}'].get.operationId, 'getParcelsById')
  assert.match(fixed.paths['/parcels/{id}'].get.description, /^TODO/)
  assert.ok(fix.manual.length > 0)
})

test('HTML fix labels fields in place and describes the real form action', () => {
  const fix = buildFix('<html><head><title>x</title><link rel="canonical" href="https://d.example/"></head><body><form action="/book" method="post"><input name="full_name"></form></body></html>', { yaml })
  assert.match(fix.content, /<input aria-label="Full name" name="full_name">/)
  assert.match(fix.content, /"@type": "ReserveAction"/)
  assert.match(fix.content, /https:\/\/d\.example\/book/)
})

test('fix cannot be used to close the JSON-LD script early', () => {
  const fix = buildFix('<html><head><title></title></head><body><form action="/x</script><script>alert(1)</script>"><input></form></body></html>', { yaml })
  const injected = fix.content.slice(0, fix.content.indexOf('</head>'))
  assert.equal((injected.match(/<\/script>/g) || []).length, 1)
})

test('addedLines returns only new line numbers', () => {
  assert.deepEqual(addedLines('a\nb\nc', 'a\nx\nb\nc\ny'), [2, 5])
  assert.deepEqual(addedLines('a', 'a'), [])
})

test('three sample sites cover a spread of scores, and every fix helps without a perfect score', () => {
  assert.equal(SAMPLES.length, 3)
  const scores = []
  for (const site of SAMPLES) for (const file of site.files) {
    const before = run(file.text)
    assert.equal(before.kind, file.kind, `${site.name} ${file.name}`)
    scores.push(before.score)
    const fix = buildFix(file.text, { yaml })
    if (before.score === 100) { assert.equal(fix, null); continue }
    const after = run(fix.content, file.kind)
    assert.ok(after.score > before.score || before.score >= 90, `${site.name} ${file.name}: ${before.score} -> ${after.score}`)
    assert.ok(after.score >= before.score)
    assert.ok(fix.added.length > 0)
  }
  assert.ok(Math.min(...scores) < 40 && Math.max(...scores) >= 95, scores.join())
})

test('large files still get a corrected version with marked lines', () => {
  const paths = Object.fromEntries(Array.from({ length: 700 }, (_, i) => [`/a${i}`, { get: { responses: { 200: { description: 'x' } } } }]))
  const text = JSON.stringify({ openapi: '3.1.0', paths }, null, 2)
  const fix = buildFix(text, { yaml })
  const lines = fix.content.split('\n')
  const marked = new Set(fix.added)
  assert.ok(marked.size >= 1400)
  // Every inserted name is marked, and lines carried over untouched are not.
  lines.forEach((line, index) => {
    if (line.includes('"operationId"')) assert.ok(marked.has(index + 1), line)
    if (/"\/a\d+": \{/.test(line)) assert.ok(!marked.has(index + 1), line)
  })
  const report = run(text)
  assert.match(text.split('\n')[report.checks.find((check) => check.id === 'operation-id').lines[699] - 1], /"get"/)
})

test('findings read correctly for one item and for several', () => {
  const detail = (text, id) => run(text).checks.find((check) => check.id === id).detail
  assert.equal(detail('<form><input name="a"></form>', 'labels'), '1 of 1 field has no label.')
  assert.equal(detail('<form><input name="a"><input name="b"></form>', 'labels'), '2 of 2 fields have no label.')
  assert.equal(detail('# A\n\n- https://a.example/x\n- [B](https://a.example/b)\n', 'entries'), '1 of 2 links is a bare URL.')
})
