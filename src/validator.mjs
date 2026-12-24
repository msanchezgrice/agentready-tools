// Static agent-readiness checks for llms.txt, OpenAPI and HTML.
// Runs unchanged in the browser and in Node. Nothing here touches the network.
// YAML support is injected (`yaml` option) so JSON, HTML and llms.txt need no dependency.

export const KINDS = {
  llms: { label: 'llms.txt', file: 'llms.txt' },
  openapi: { label: 'OpenAPI', file: 'openapi.json' },
  html: { label: 'HTML', file: 'index.html' },
}

// `basis` says where a check comes from, so house advice is never passed off as a standard.
export const CHECKS = {
  llms: [
    { id: 'title', label: 'Site name as the first heading', weight: 20, basis: 'llms.txt proposal', why: 'The only required line. Agents use it to name the source they cite.' },
    { id: 'summary', label: 'One-line summary in a blockquote', weight: 15, basis: 'llms.txt proposal', why: 'Tells an agent whether the rest of the file is worth reading.' },
    { id: 'sections', label: 'Links grouped under headings', weight: 15, basis: 'llms.txt proposal', why: 'Lets an agent open one section instead of every link.' },
    { id: 'entries', label: 'Entries written as [name](url)', weight: 10, basis: 'llms.txt proposal', why: 'Parsers skip bare URLs and loose text.' },
    { id: 'notes', label: 'A note after each link', weight: 10, basis: 'llms.txt proposal', why: 'Without one, an agent has to fetch the page to learn what it covers.' },
    { id: 'absolute', label: 'Absolute https links', weight: 10, basis: 'AgentReady', why: 'The file is often read out of context, where relative paths lead nowhere.' },
    { id: 'machine', label: 'Link to an API, MCP server or catalog', weight: 10, basis: 'AgentReady', why: 'Moves an agent from reading about the product to using it.' },
    { id: 'guidance', label: 'When to use this site, and when not to', weight: 5, basis: 'AgentReady', why: 'Helps an agent choose correctly between similar sites.' },
    { id: 'placeholder', label: 'No leftover placeholder text', weight: 5, basis: 'AgentReady', why: 'Agents repeat what they read, including TODO.' },
  ],
  openapi: [
    { id: 'version', label: 'OpenAPI 3.x document', weight: 10, basis: 'OpenAPI', why: 'Many tool generators only read version 3.' },
    { id: 'info', label: 'Title, version and description', weight: 10, basis: 'AgentReady', why: 'The description becomes the summary an agent sees for the whole API.' },
    { id: 'servers', label: 'Absolute https server URL', weight: 10, basis: 'AgentReady', why: 'Without it an agent has to guess the host.' },
    { id: 'operation-id', label: 'Unique operationId on every operation', weight: 20, basis: 'AgentReady', why: 'It becomes the tool name. Missing ones are skipped or auto-named.' },
    { id: 'descriptions', label: 'Description on every operation', weight: 15, basis: 'AgentReady', why: 'Agents choose between tools by reading these.' },
    { id: 'parameters', label: 'Description on every parameter', weight: 10, basis: 'AgentReady', why: 'Names like id or q are not enough to fill in a value correctly.' },
    { id: 'results', label: 'Schema for successful responses', weight: 10, basis: 'AgentReady', why: 'An agent needs the shape of a result to use it in the next step.' },
    { id: 'errors', label: 'At least one 4xx response per operation', weight: 5, basis: 'AgentReady', why: 'Shows an agent how to recover instead of retrying blindly.' },
    { id: 'security', label: 'Authentication stated for every operation', weight: 10, basis: 'OpenAPI', why: 'Say which credential is needed, or use an empty list for none.' },
  ],
  html: [
    { id: 'text', label: 'Readable text without JavaScript', weight: 15, basis: 'AgentReady', why: 'Many crawlers read the first response and never run scripts.' },
    { id: 'title', label: 'Title and meta description', weight: 10, basis: 'HTML', why: 'Used as the name and summary when the page is cited.' },
    { id: 'structure', label: 'One h1 inside a main landmark', weight: 10, basis: 'WCAG technique', why: 'Separates the content from navigation and footers.' },
    { id: 'jsonld', label: 'Valid JSON-LD', weight: 10, basis: 'schema.org', why: 'States facts such as name, price and hours without guesswork.' },
    { id: 'action', label: 'Structured action with a target', weight: 15, basis: 'schema.org', why: 'A potentialAction tells an agent what can be done here and where to send it.' },
    { id: 'labels', label: 'Label on every form field', weight: 15, basis: 'WCAG 3.3.2', why: 'Browser agents find fields by accessible name. Placeholders are unreliable.' },
    { id: 'names', label: 'Name on every button and link', weight: 10, basis: 'WCAG 4.1.2', why: 'An icon with no name reads as an empty button.' },
    { id: 'discovery', label: 'Link to a machine-readable version', weight: 10, basis: 'RFC 8631', why: 'A link tag to llms.txt, Markdown or an API description saves a crawl.' },
    { id: 'canonical', label: 'Canonical URL, and indexing allowed', weight: 5, basis: 'RFC 6596', why: 'Gives citations one stable address.' },
  ],
}

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']
const TODO = /\bTODO\b|\bTBD\b|lorem ipsum|YOUR-DOMAIN/i
const MACHINE = /openapi|swagger|\bmcp\b|api-catalog|asyncapi|graphql|agent-card/i

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const real = (value) => typeof value === 'string' && value.trim() !== '' && !TODO.test(value)
const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`
const pass = (detail) => ({ status: 'pass', detail, lines: [] })
const fail = (detail, lines = []) => ({ status: 'fail', detail, lines })
const warn = (detail, lines = []) => ({ status: 'warn', detail, lines })
const skip = (detail) => ({ status: 'na', detail, lines: [] })

/** Pass when nothing is bad, warn when up to half is, fail otherwise. */
function ratio(bad, total, noun, [one, many], lines, good) {
  if (total === 0) return skip(`No ${noun}s in this file.`)
  if (bad === 0) return pass(good)
  return (bad / total <= 0.5 ? warn : fail)(`${bad} of ${plural(total, noun)} ${bad === 1 ? one : many}.`, lines)
}

export function detectKind(text) {
  const start = text.trimStart()
  if (start.startsWith('<')) return 'html'
  if (/^[{[]/.test(start) || /^["']?(openapi|swagger)["']?\s*:/m.test(text)) return 'openapi'
  return 'llms'
}

/**
 * @param {string} text
 * @param {{ kind?: 'llms'|'openapi'|'html', yaml?: { parse: Function, stringify: Function } }} [options]
 */
export function validate(text, { kind = detectKind(text), yaml } = {}) {
  if (!text.trim()) return { kind, score: null, checks: [], error: null }
  let results
  try {
    results = kind === 'llms' ? checkLlms(text) : kind === 'html' ? checkHtml(text) : checkOpenapi(text, yaml)
  } catch (error) {
    if (!(error instanceof InputError)) throw error
    return { kind, score: 0, checks: [], error: error.message }
  }
  const checks = CHECKS[kind].map((check) => ({ ...check, ...results[check.id] }))
  const scored = checks.filter((check) => check.status !== 'na')
  const total = scored.reduce((sum, check) => sum + check.weight, 0)
  const earned = scored.reduce((sum, check) => sum + check.weight * { pass: 1, warn: 0.5, fail: 0 }[check.status], 0)
  // Floor, so 100 always means every applicable check passed.
  return { kind, score: Math.floor((100 * earned) / total), checks, error: null }
}

/** Returns a corrected file, or null when there is nothing to correct. Unknown facts become TODO. */
export function buildFix(text, { kind = detectKind(text), yaml } = {}) {
  const report = validate(text, { kind, yaml })
  if (report.score === null || report.error || report.score === 100) return null
  const failing = new Set(report.checks.filter((check) => check.status === 'fail' || check.status === 'warn').map((check) => check.id))
  const { before = text, content, manual, language = kind === 'html' ? 'html' : 'markdown' } =
    kind === 'llms' ? fixLlms(text, failing) : kind === 'html' ? fixHtml(text, failing) : fixOpenapi(text, failing, yaml)
  return { kind, language, content, manual, added: addedLines(before, content) }
}

class InputError extends Error {}

/** Line numbers in `after` that are not in `before` (longest common subsequence). */
export function addedLines(before, after) {
  const a = before.split('\n'), b = after.split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length, endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
  const rows = endA - start, cols = endB - start
  if (rows * cols > 4_000_000) return resync(a, b, start, endA, endB)
  const width = cols + 1
  const table = new Uint32Array((rows + 1) * width)
  for (let i = rows - 1; i >= 0; i--) for (let j = cols - 1; j >= 0; j--) {
    table[i * width + j] = a[start + i] === b[start + j]
      ? table[(i + 1) * width + j + 1] + 1
      : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
  }
  const added = []
  for (let i = 0, j = 0; j < cols;) {
    if (i < rows && a[start + i] === b[start + j]) { i++; j++ }
    else if (i < rows && table[(i + 1) * width + j] >= table[i * width + j + 1]) i++
    else { added.push(start + j + 1); j++ }
  }
  return added
}

/** Linear fallback for large files: at each mismatch, find the nearest point where two lines agree again. */
function resync(a, b, start, endA, endB) {
  const added = []
  const agrees = (i, j) => a[i] === b[j] && (i + 1 >= endA || a[i + 1] === b[j + 1])
  let i = start, j = start
  while (j < endB) {
    if (i < endA && a[i] === b[j]) { i++; j++; continue }
    let skipA = 0, skipB = 1
    search: for (let gap = 1; gap <= 60; gap++) for (let da = 0; da <= gap; da++) {
      if (i + da < endA && j + gap - da < endB && agrees(i + da, j + gap - da)) { skipA = da; skipB = gap - da; break search }
    }
    for (let n = 0; n < skipB; n++) added.push(j + n + 1)
    i += skipA
    j += skipB
  }
  return added
}

/* ---------- llms.txt ---------- */

function parseLlms(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const doc = { lines, title: null, titles: [], summary: null, sections: [], entries: [], todo: [], firstText: null }
  let fenced = false
  lines.forEach((raw, index) => {
    const line = raw.trim(), number = index + 1
    if (/^(```|~~~)/.test(line)) { fenced = !fenced; return }
    if (fenced || !line) return
    if (TODO.test(line)) doc.todo.push(number)
    doc.firstText ??= number
    let match
    if ((match = /^#\s+(.+)/.exec(line))) {
      doc.titles.push(number)
      doc.title ??= { text: match[1], line: number }
    } else if ((match = /^##\s+(.+)/.exec(line))) {
      doc.sections.push({ name: match[1], line: number, links: 0 })
    } else if ((match = /^>\s*(.+)/.exec(line))) {
      if (doc.sections.length === 0) doc.summary ??= { text: match[1], line: number }
    } else if ((match = /^[-*+]\s+(.+)/.exec(line))) {
      const link = /^\[([^\]]+)\]\(\s*([^)\s]+)[^)]*\)\s*(?:[:\u2013\u2014-]\s*(.*))?/.exec(match[1])
      const bare = !link && /(https?:\/\/\S+)/.exec(match[1])
      if (!link && !bare) return
      const section = doc.sections.at(-1)
      if (section) section.links++
      doc.entries.push({ line: number, bare: Boolean(bare), name: link?.[1] ?? '', url: link ? link[2] : bare[1], note: link?.[3] ?? '', section: section?.name ?? '' })
    }
  })
  return doc
}

function checkLlms(text) {
  const doc = parseLlms(text)
  const { entries } = doc
  const bare = entries.filter((entry) => entry.bare)
  const noNote = entries.filter((entry) => !real(entry.note))
  const notAbsolute = entries.filter((entry) => !/^https:\/\//i.test(entry.url))
  const linesOf = (list) => list.map((entry) => entry.line)
  const guidance = /when (not )?to use|instructions|guidance|for (ai )?agents|limits|not for/i
  const none = 'No links found, so an agent has nowhere to go next.'
  const machine = entries.find((entry) => MACHINE.test(`${entry.name} ${entry.url}`) && !TODO.test(`${entry.url} ${entry.note}`))
  return {
    title: !doc.title || TODO.test(doc.title.text) ? fail('Start the file with “# Your site name”.', doc.firstText ? [doc.firstText] : [])
      : doc.titles.length > 1 ? warn('More than one top-level heading. Keep the first and use ## for the rest.', doc.titles.slice(1))
        : doc.title.line !== doc.firstText ? warn('The heading should be the first line.', [doc.firstText])
          : pass(`Named “${doc.title.text}”.`),
    summary: real(doc.summary?.text) ? pass('Summary found.') : fail('Add a “> ” line under the title that says what the site does.', doc.summary ? [doc.summary.line] : doc.title ? [doc.title.line] : []),
    sections: doc.sections.some((section) => section.links) ? pass(`${plural(doc.sections.filter((section) => section.links).length, 'section')} with links.`)
      : entries.length ? fail('Links are not grouped. Put them under “## ” headings.', [entries[0].line]) : fail(none),
    entries: entries.length ? ratio(bare.length, entries.length, 'link', ['is a bare URL', 'are bare URLs'], linesOf(bare), 'All links use the expected form.') : fail(none),
    notes: entries.length ? ratio(noNote.length, entries.length, 'link', ['has no note', 'have no note'], linesOf(noNote), 'Every link says what it covers.') : fail(none),
    absolute: entries.length ? ratio(notAbsolute.length, entries.length, 'link', ['is relative or not https', 'are relative or not https'], linesOf(notAbsolute), 'All links are absolute https.') : fail(none),
    machine: machine ? pass(`Found ${machine.name || machine.url}.`) : fail('No link to an OpenAPI file, MCP server or API catalog.'),
    guidance: doc.sections.some((section) => guidance.test(section.name)) ? pass('Usage guidance found.') : warn('No section says when an agent should or should not use this site.'),
    placeholder: doc.todo.length ? fail(`${plural(doc.todo.length, 'line')} still contain placeholder text.`, doc.todo) : pass('None found.'),
  }
}

function originOf(urls) {
  for (const url of urls) {
    try { const { protocol, origin } = new URL(url); if (/^https?:$/.test(protocol)) return origin.replace(/^http:/, 'https:') } catch { /* relative */ }
  }
  return null
}

const titleCase = (value) => { const words = value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_.]+/g, ' ').trim().toLowerCase(); return words.charAt(0).toUpperCase() + words.slice(1) }

function nameFromUrl(url) {
  const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '').split('/').filter(Boolean).at(-1)
  return path ? titleCase(path.replace(/\.\w+$/, '')) : 'Home'
}

function fixLlms(text, failing) {
  const doc = parseLlms(text)
  const origin = originOf(doc.entries.map((entry) => entry.url))
  const lines = [...doc.lines]
  for (const entry of doc.entries) {
    const url = entry.url.startsWith('/') && origin ? origin + entry.url : entry.url
    if (!entry.bare && url === entry.url && real(entry.note)) continue
    lines[entry.line - 1] = `- [${entry.name || nameFromUrl(url)}](${url}): ${entry.note || 'TODO: what this page answers'}`
  }
  const head = []
  if (!doc.title) head.push('# TODO: site name', '')
  const summary = ['> TODO: one sentence on what this site does and who it is for']
  if (failing.has('summary') && !doc.summary) {
    if (doc.title) lines.splice(doc.title.line, 0, '', ...summary)
    else head.push(...summary, '')
  }
  if (failing.has('sections') && doc.entries.length) {
    const first = lines.findIndex((line) => /^\s*[-*+]\s+\[/.test(line))
    lines.splice(first, 0, '## Pages', '')
  }
  while (lines.length && !lines.at(-1).trim()) lines.pop()
  const base = origin ?? 'https://YOUR-DOMAIN'
  if (!doc.entries.length) lines.push('', '## Pages', '', `- [Home](${base}/): TODO: what this page answers`)
  if (failing.has('machine')) lines.push('', '## API', '', `- [OpenAPI](${base}/openapi.json): TODO: publish this file or remove this line`)
  if (failing.has('guidance')) lines.push('', '## When to use this site', '', '- TODO: the task an agent should come here for', '- TODO: what an agent should not use this site for')
  return { before: doc.lines.join('\n'), content: `${[...head, ...lines].join('\n')}\n`, manual: ['Replace each TODO. Placeholder text does not earn points.'] }
}

/* ---------- OpenAPI ---------- */

function parseOpenapi(text, yaml) {
  let doc, json = false, jsonError = null
  if (/^\s*[{[]/.test(text)) {
    try { doc = JSON.parse(text); json = true } catch (error) { jsonError = error }
  }
  if (!json) {
    if (!yaml && !jsonError) throw new InputError('This looks like YAML, and no YAML parser is available.')
    try {
      if (!yaml) throw jsonError
      // 'error' hides warnings but still throws on a syntax error. 'silent' would swallow both.
      doc = yaml.parse(text, { logLevel: 'error' })
    } catch (error) {
      throw new InputError(`This is not valid ${jsonError ? 'JSON' : 'YAML'}: ${String((jsonError ?? error).message).split('\n')[0]}`)
    }
  }
  if (!isObject(doc)) throw new InputError('An OpenAPI document must be an object with openapi, info and paths.')
  return { doc, json }
}

function deref(doc, node) {
  for (let hops = 0; isObject(node) && typeof node.$ref === 'string'; hops++) {
    if (hops > 20 || !node.$ref.startsWith('#/')) return null
    node = node.$ref.slice(2).split('/').reduce((at, key) => (isObject(at) || Array.isArray(at) ? at[decodeKey(key)] : undefined), doc)
  }
  return isObject(node) ? node : null
}
const decodeKey = (key) => { try { return decodeURIComponent(key).replace(/~1/g, '/').replace(/~0/g, '~') } catch { return key } }

function operationsOf(doc) {
  const out = []
  if (!isObject(doc.paths)) return out
  for (const [path, item] of Object.entries(doc.paths)) {
    if (!isObject(item)) continue
    for (const method of METHODS) {
      if (!isObject(item[method])) continue
      const list = [item.parameters, item[method].parameters].flatMap((value) => (Array.isArray(value) ? value : []))
      out.push({ path, method, op: item[method], parameters: list.map((node) => deref(doc, node) ?? {}) })
    }
  }
  return out
}

/** Finds the source line of each operation from its path key and the method key that follows it. */
function locateOperations(text, operations) {
  const keys = new Map()
  text.split('\n').forEach((line, index) => {
    const match = /^\s*(?:"([^"]*)"|'([^']*)'|([^\s"'#][^:]*?))\s*:(?:\s|$)/.exec(line)
    const key = match && (match[1] ?? match[2] ?? match[3])
    if (key) keys.has(key) ? keys.get(key).push(index + 1) : keys.set(key, [index + 1])
  })
  const after = (key, line) => {
    const list = keys.get(key) ?? []
    let low = 0, high = list.length
    while (low < high) { const mid = (low + high) >> 1; if (list[mid] > line) high = mid; else low = mid + 1 }
    return list[low] ?? null
  }
  const root = after('paths', 0) ?? 0
  for (const item of operations) {
    const path = after(item.path, root)
    item.line = path === null ? null : after(item.method, path) ?? path
  }
  return { lineOf: (key) => { const line = after(key, 0); return line === null ? [] : [line] } }
}

function checkOpenapi(text, yaml) {
  const { doc } = parseOpenapi(text, yaml)
  const operations = operationsOf(doc)
  const { lineOf } = locateOperations(text, operations)
  const info = isObject(doc.info) ? doc.info : {}
  const servers = Array.isArray(doc.servers) ? doc.servers.filter(isObject) : []
  const schemes = isObject(doc.components?.securitySchemes) ? doc.components.securitySchemes : isObject(doc.securityDefinitions) ? doc.securityDefinitions : {}
  const counts = new Map()
  for (const { op } of operations) if (real(op.operationId)) counts.set(op.operationId, (counts.get(op.operationId) ?? 0) + 1)

  const about = (test, problem, good) => {
    if (!operations.length) return fail('No operations found under paths.', lineOf('paths'))
    const bad = operations.filter((item) => !test(item))
    return ratio(bad.length, operations.length, 'operation', problem, bad.map((item) => item.line).filter(Boolean), good)
  }
  const responses = (op) => (isObject(op.responses) ? Object.entries(op.responses) : [])
  const parameters = operations.flatMap((item) => item.parameters.map((parameter) => ({ parameter, line: item.line })))
  const vague = parameters.filter(({ parameter }) => !real(parameter.description))
  const missingInfo = ['title', 'version', 'description'].filter((key) => !real(key === 'version' && typeof info[key] === 'number' ? String(info[key]) : info[key]))
  const version = String(doc.openapi ?? '')
  const statesSecurity = ({ op }) => {
    const security = op.security ?? doc.security
    return Array.isArray(security) && security.every((need) => isObject(need) && Object.keys(need).every((name) => name in schemes))
  }

  return {
    version: /^3\.\d/.test(version) ? pass(`Version ${version}.`) : doc.swagger ? fail('Swagger 2.0. Convert it to OpenAPI 3.', lineOf('swagger')) : fail('Add “openapi”: “3.1.0” at the top.', lineOf('openapi')),
    info: missingInfo.length === 0 ? pass('All three are present.') : (missingInfo.length === 1 ? warn : fail)(`Missing: ${missingInfo.join(', ')}.`, lineOf('info')),
    servers: servers.some((server) => /^https:\/\//i.test(server.url) && real(server.url)) ? pass(`Calls go to ${servers.find((server) => /^https:\/\//i.test(server.url)).url}.`) : fail(servers.length ? 'The server URL is not absolute https.' : 'No servers listed.', lineOf('servers')),
    'operation-id': about(({ op }) => real(op.operationId) && counts.get(op.operationId) === 1, ['has a missing or repeated operationId', 'have a missing or repeated operationId'], 'Every operation has its own name.'),
    descriptions: about(({ op }) => real(op.description) || (real(op.summary) && op.summary.trim().split(/\s+/).length >= 4), ['has no usable description', 'have no usable description'], 'Every operation is described.'),
    parameters: ratio(vague.length, parameters.length, 'parameter', ['has no description', 'have no description'], [...new Set(vague.map((item) => item.line).filter(Boolean))], 'Every parameter is described.'),
    results: about(({ op }) => responses(op).some(([code, node]) => {
      if (!/^2/.test(code)) return false
      const response = deref(doc, node)
      return code === '204' || isObject(response?.schema) || (isObject(response?.content) && Object.values(response.content).some((media) => isObject(media?.schema)))
    }), ['returns an undocumented result', 'return an undocumented result'], 'Every success result has a schema.'),
    errors: about(({ op }) => responses(op).some(([code]) => /^(4|default$)/.test(code)), ['documents no error response', 'document no error response'], 'Every operation documents an error.'),
    security: about(statesSecurity, ['does not say how to authenticate', 'do not say how to authenticate'], 'Every operation states its access rules.'),
  }
}

function operationName(method, path, used) {
  const verb = { post: 'create', put: 'replace', patch: 'update' }[method] ?? method
  const words = path.split('/').filter(Boolean).map((part) => (part.startsWith('{') ? `by-${part.slice(1, -1)}` : part)).join('-').split(/[^A-Za-z0-9]+/).filter(Boolean)
  const base = verb + (words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('') || 'Root')
  let name = base
  for (let n = 2; used.has(name); n++) name = base + n
  used.add(name)
  return name
}

function fixOpenapi(text, failing, yaml) {
  const { doc, json } = parseOpenapi(text, yaml)
  const print = json ? (value) => `${JSON.stringify(value, null, 2)}\n` : (value) => yaml.stringify(value)
  const before = print(doc)
  const manual = ['Replace each TODO. Placeholder text does not earn points.']
  if (failing.has('version') && !doc.swagger && doc.openapi === undefined) doc.openapi = '3.1.0'
  if (doc.swagger) manual.push('Convert the document from Swagger 2.0 to OpenAPI 3 first.')
  if (failing.has('info')) {
    if (!isObject(doc.info)) doc.info = {}
    doc.info.title ??= 'TODO: API name'
    doc.info.version ??= '1.0.0'
    doc.info.description ??= 'TODO: what this API does and who it is for'
  }
  if (failing.has('servers') && !doc.servers && !doc.swagger) doc.servers = [{ url: 'https://api.YOUR-DOMAIN' }]
  const used = new Set()
  for (const { path, method, op, parameters } of operationsOf(doc)) {
    if (!real(op.operationId) || used.has(op.operationId)) op.operationId = operationName(method, path, used)
    else used.add(op.operationId)
    if (failing.has('descriptions') && !real(op.description) && !(real(op.summary) && op.summary.trim().split(/\s+/).length >= 4)) op.description = 'TODO: when to call this and what it changes'
    for (const parameter of parameters) if (!real(parameter.description)) parameter.description = 'TODO: what this value means, with an example'
    if (failing.has('errors') && isObject(op.responses) && !Object.keys(op.responses).some((code) => /^(4|default$)/.test(code))) op.responses['4XX'] = { description: 'TODO: what went wrong and how to correct the request' }
  }
  if (failing.has('results')) manual.push('Add a schema to each success response. The file does not show what your API returns.')
  if (failing.has('security')) manual.push('State the credential each operation needs, or “security: []” if it needs none.')
  if (!json) manual.push('YAML comments are not kept in the corrected file.')
  return { before, content: print(doc), manual, language: json ? 'json' : 'yaml' }
}

/* ---------- HTML ---------- */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const RAW = new Set(['script', 'style', 'textarea', 'title', 'template', 'noscript'])
const decode = (value) => value.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[name])

function tokenize(html) {
  const tokens = []
  let at = 0
  const text = (from, to) => { if (to > from) tokens.push({ type: 'text', text: html.slice(from, to), start: from }) }
  while (at < html.length) {
    const open = html.indexOf('<', at)
    if (open < 0) { text(at, html.length); break }
    text(at, open)
    if (html.startsWith('<!--', open)) { const end = html.indexOf('-->', open + 4); at = end < 0 ? html.length : end + 3; continue }
    if (/[!?]/.test(html[open + 1] ?? '')) { const end = html.indexOf('>', open); at = end < 0 ? html.length : end + 1; continue }
    const match = /^<(\/?)([a-zA-Z][\w:-]*)/.exec(html.slice(open, open + 80))
    if (!match) { text(open, open + 1); at = open + 1; continue }
    let end = open + match[0].length, quote = ''
    for (; end < html.length; end++) {
      const char = html[end]
      if (quote) { if (char === quote) quote = '' } else if ((char === '"' || char === "'") && /=\s*$/.test(html.slice(Math.max(0, end - 8), end))) quote = char
      else if (char === '>') break
    }
    const name = match[2].toLowerCase()
    const attrs = Object.create(null)
    for (const [, key, a, b, c] of html.slice(open + match[0].length, end).matchAll(/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[key.toLowerCase()] ??= decode(a ?? b ?? c ?? '')
    const tag = { type: match[1] ? 'close' : 'open', name, attrs, start: open, nameEnd: open + match[0].length }
    tokens.push(tag)
    at = end + 1
    if (tag.type === 'open' && RAW.has(name)) {
      const rest = html.slice(at).search(new RegExp(`</${name}\\b`, 'i'))
      const stop = rest < 0 ? html.length : at + rest
      tag.raw = html.slice(at, stop)
      at = stop
    }
  }
  return tokens
}

function parseHtml(html) {
  const starts = [0]
  for (let at = html.indexOf('\n'); at >= 0; at = html.indexOf('\n', at + 1)) starts.push(at + 1)
  const lineAt = (offset) => { let low = 0, high = starts.length - 1; while (low < high) { const mid = (low + high + 1) >> 1; if (starts[mid] <= offset) low = mid; else high = mid - 1 } return low + 1 }
  const page = { tokens: tokenize(html), lineAt, title: '', metas: [], links: [], h1: [], main: false, jsonld: [], fields: [], controls: [], forms: [], text: '', headEnd: null }
  const labelled = new Set(), stack = []
  for (const token of page.tokens) {
    if (token.type === 'text') {
      if (stack.some((item) => item.name === 'head')) continue
      page.text += ` ${token.text}`
      for (const item of stack) if (item.control) item.control.name += token.text
      continue
    }
    const { name, attrs, start } = token
    if (token.type === 'close') {
      if (name === 'head') page.headEnd ??= start
      const open = stack.findLastIndex((item) => item.name === name)
      if (open >= 0) stack.length = open
      continue
    }
    if (name === 'title') { if (!stack.some((item) => item.name === 'svg')) page.title ||= decode(token.raw).trim() }
    else if (name === 'meta') page.metas.push(attrs)
    else if (name === 'link') page.links.push(attrs)
    else if (name === 'h1') page.h1.push({ start, inMain: stack.some((item) => item.name === 'main' || item.role === 'main') })
    else if (name === 'script' && /ld\+json/i.test(attrs.type ?? '')) page.jsonld.push({ raw: token.raw, start })
    if (name === 'main' || attrs.role === 'main') page.main = true
    if (name === 'form') page.forms.push({ attrs, start, fields: [] })
    if (name === 'label' && attrs.for) labelled.add(attrs.for)
    if (name === 'img') for (const item of stack) if (item.control) item.control.name += attrs.alt ?? ''
    const named = attrs['aria-label']?.trim() || attrs['aria-labelledby']?.trim() || attrs.title?.trim()
    if (named) for (const item of stack) if (item.control) item.control.name += named
    const type = (attrs.type ?? 'text').toLowerCase()
    let control = null
    if (name === 'select' || name === 'textarea' || (name === 'input' && !['hidden', 'submit', 'button', 'reset', 'image'].includes(type))) {
      const field = { token, attrs, start, named: Boolean(named) || stack.some((item) => item.name === 'label') }
      page.fields.push(field)
      if (stack.some((item) => item.name === 'form')) page.forms.at(-1)?.fields.push(field)
    } else if (name === 'button' || (name === 'a' && attrs.href !== undefined)) {
      control = { start, name: named ?? '' }
      page.controls.push(control)
    }
    if (!VOID.has(name) && !RAW.has(name)) stack.push({ name, role: attrs.role, control })
  }
  for (const field of page.fields) field.named ||= labelled.has(field.attrs.id)
  page.text = decode(page.text).replace(/\s+/g, ' ').trim()
  return page
}

const metaOf = (page, name) => page.metas.find((meta) => meta.name?.toLowerCase() === name)?.content ?? ''
const linkOf = (page, rel) => page.links.find((link) => (link.rel ?? '').toLowerCase().split(/\s+/).includes(rel))

function findActions(node, found = [], depth = 0) {
  if (depth > 12 || node === null || typeof node !== 'object') return found
  if (Array.isArray(node)) { for (const item of node) findActions(item, found, depth + 1); return found }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'potentialAction') found.push(...(Array.isArray(value) ? value : [value]).filter(isObject))
    findActions(value, found, depth + 1)
  }
  return found
}
const targetOf = (action) => [action.target].flat().map((target) => (isObject(target) ? target.urlTemplate ?? target.url : target)).find(real)

function checkHtml(text) {
  const page = parseHtml(text)
  const { lineAt } = page
  const description = metaOf(page, 'description')
  const blocks = page.jsonld.map((block) => { try { return { ...block, data: JSON.parse(block.raw) } } catch { return { ...block, broken: true } } })
  const broken = blocks.filter((block) => block.broken)
  const actions = blocks.flatMap((block) => findActions(block.data ?? null))
  const target = actions.map(targetOf).find(Boolean)
  const unlabelled = page.fields.filter((field) => !field.named)
  const nameless = page.controls.filter((control) => !control.name.trim())
  const lines = (list) => list.map((item) => lineAt(item.start))
  const discovery = page.links.find((link) => /\b(service-desc|service-doc|api-catalog)\b/i.test(link.rel ?? '') || /text\/markdown/i.test(link.type ?? '') || /llms(-full)?\.txt/i.test(link.href ?? ''))
  const noindex = page.metas.some((meta) => /^(robots|googlebot)$/i.test(meta.name ?? '') && /noindex|none/i.test(meta.content ?? ''))
  const canonical = linkOf(page, 'canonical')?.href ?? ''
  const length = page.text.length
  return {
    text: length >= 200 ? pass(`${length.toLocaleString('en-US')} characters are readable as served.`) : (length >= 80 ? warn : fail)(`Only ${length} characters are readable before scripts run.`),
    title: real(page.title) && real(description) ? pass('Both are present.') : real(page.title) || real(description) ? warn(real(page.title) ? 'The meta description is missing.' : 'The title is missing.') : fail('Both are missing.'),
    structure: page.h1.length === 1 && page.h1[0].inMain ? pass('One h1, inside main.')
      : page.h1.length === 0 && !page.main ? fail('There is no h1 and no main element.')
        : warn(page.h1.length === 0 ? 'There is no h1.' : page.h1.length > 1 ? `There are ${page.h1.length} h1 headings.` : page.main ? 'The h1 is outside main.' : 'There is no main element.', lines(page.h1.length > 1 ? page.h1.slice(1) : page.h1)),
    jsonld: broken.length ? fail('A JSON-LD block does not parse as JSON.', lines(broken)) : blocks.length ? pass(`${plural(blocks.length, 'block')} found.`) : fail('No JSON-LD on the page.'),
    action: target ? pass(`Points to ${target}.`) : actions.length ? warn('The action has no usable target URL.', lines(page.jsonld)) : fail('No potentialAction in the JSON-LD.', page.forms.length ? lines(page.forms.slice(0, 1)) : []),
    labels: ratio(unlabelled.length, page.fields.length, 'field', ['has no label', 'have no label'], lines(unlabelled), 'Every field is labeled.'),
    names: ratio(nameless.length, page.controls.length, 'control', ['has no name', 'have no name'], lines(nameless), 'Every control is named.'),
    discovery: discovery ? pass(`Links to ${discovery.href ?? 'a machine-readable file'}.`) : fail('No link tag points to llms.txt, Markdown or an API description.'),
    canonical: noindex ? fail('A robots meta tag blocks indexing.') : /^https?:\/\//i.test(canonical) && real(canonical) ? pass(canonical) : fail(canonical ? 'The canonical URL is not absolute.' : 'No canonical link.'),
  }
}

function actionType(form) {
  const words = `${form.attrs.action ?? ''} ${form.attrs.id ?? ''} ${form.attrs.name ?? ''} ${form.attrs.role ?? ''}`.toLowerCase()
  if (/book|appoint|reserv|schedul/.test(words)) return 'ReserveAction'
  if (/order|checkout|cart/.test(words)) return 'OrderAction'
  if (/quote/.test(words)) return 'QuoteAction'
  if (/track/.test(words)) return 'TrackAction'
  if (/subscribe|newsletter/.test(words)) return 'SubscribeAction'
  if (/register|sign-?up/.test(words)) return 'RegisterAction'
  if (/search/.test(words) || form.fields.some((field) => field.attrs.type === 'search' || field.attrs.name === 'q')) return 'SearchAction'
  return 'CommunicateAction'
}

const attribute = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function fixHtml(text, failing) {
  const page = parseHtml(text)
  const manual = ['Replace each TODO. Placeholder text does not earn points.']
  const edits = []
  const head = []
  const canonical = linkOf(page, 'canonical')?.href
  const origin = originOf([canonical ?? '', ...page.metas.filter((meta) => meta.property === 'og:url').map((meta) => meta.content ?? '')]) ?? 'https://YOUR-DOMAIN'
  if (!page.title) head.push('<title>TODO: page title</title>')
  if (!metaOf(page, 'description')) head.push('<meta name="description" content="TODO: one sentence on what this page offers">')
  if (!canonical) head.push(`<link rel="canonical" href="${origin}/">`)
  if (failing.has('discovery')) head.push('<link rel="alternate" type="text/markdown" href="/llms.txt" title="llms.txt">')
  if (failing.has('action') && !page.jsonld.length) {
    const form = page.forms[0]
    const action = { '@type': form ? actionType(form) : 'ViewAction', target: { '@type': 'EntryPoint', urlTemplate: origin + '/' } }
    if (form) {
      try { action.target.urlTemplate = new URL(form.attrs.action || '/', `${origin}/`).href } catch { /* keep the origin */ }
      action.target.httpMethod = (form.attrs.method || 'get').toUpperCase()
    }
    const data = { '@context': 'https://schema.org', '@type': 'WebSite', name: page.title && page.title.length < 80 ? page.title : 'TODO: site name', url: `${origin}/`, potentialAction: action }
    head.push('<script type="application/ld+json">', ...JSON.stringify(data, null, 2).replace(/</g, '\\u003c').split('\n'), '</script>')
  } else if (failing.has('action')) manual.push('Add a potentialAction with a target URL to your existing JSON-LD.')
  if (head.length) {
    const bodyAt = page.tokens.find((token) => token.type === 'open' && token.name === 'body')?.start
    const at = page.headEnd ?? bodyAt ?? 0
    const block = page.headEnd === null ? ['<head>', ...head, '</head>'] : head
    const newline = at > 0 && text[at - 1] !== '\n' ? '\n' : ''
    edits.push({ at, text: `${newline}${block.join('\n')}\n` })
  }
  for (const field of page.fields) {
    if (field.named) continue
    const label = titleCase((field.attrs.placeholder || field.attrs.name || field.attrs.id || '').replace(/\*/g, '')) || 'TODO: field name'
    edits.push({ at: field.token.nameEnd, text: ` aria-label="${attribute(label)}"` })
  }
  for (const control of page.controls) {
    if (control.name.trim()) continue
    const token = page.tokens.find((item) => item.start === control.start)
    if (token.attrs['aria-label'] === undefined) edits.push({ at: token.nameEnd, text: ' aria-label="TODO: what this does"' })
  }
  if (failing.has('text')) manual.push('Send the main copy in the first HTML response instead of building it with scripts.')
  if (failing.has('structure')) manual.push('Put the page content in one main element with a single h1.')
  if (failing.has('jsonld') && page.jsonld.length) manual.push('Correct the JSON syntax in the existing JSON-LD block.')
  if (page.metas.some((meta) => /noindex/i.test(meta.content ?? ''))) manual.push('Remove noindex if this page should be found.')
  let content = text
  for (const edit of edits.sort((a, b) => b.at - a.at)) content = content.slice(0, edit.at) + edit.text + content.slice(edit.at)
  return { content, manual }
}
