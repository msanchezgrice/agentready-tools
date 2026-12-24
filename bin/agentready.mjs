#!/usr/bin/env node

const baseUrl = (process.env.AGENTREADY_BASE_URL || 'https://www.agentready.me').replace(/\/+$/, '')
const args = process.argv.slice(2)
const command = args.shift()
const json = args.includes('--json')
const noBrowser = args.includes('--no-browser')
const publishReport = args.includes('--publish-report')
const url = args.find((arg) => !arg.startsWith('--'))

/** Offline check of one file. Exit codes: 0 ok, 1 below --min, 2 bad usage or unreadable file. */
async function validateFile(argv) {
  const { readFile } = await import('node:fs/promises')
  const { KINDS, buildFix, detectKind, validate } = await import('../src/validator.mjs')
  const options = {}
  const files = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--kind' || argv[i] === '--min') options[argv[i].slice(2)] = argv[++i]
    else if (argv[i] === '--fix' || argv[i] === '--json') options[argv[i].slice(2)] = true
    else files.push(argv[i])
  }
  const min = 'min' in options ? Number(options.min) : 0
  if (files.length !== 1 || (files[0] !== '-' && files[0].startsWith('--')) || !(min >= 0 && min <= 100) || ('kind' in options && !Object.hasOwn(KINDS, options.kind ?? ''))) {
    usage()
    return 2
  }
  let text = ''
  try {
    if (files[0] === '-') for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk
    else text = await readFile(files[0], 'utf8')
  } catch (error) {
    console.error(`Cannot read ${files[0]}: ${error.code || error.message}`)
    return 2
  }
  const kind = options.kind ?? detectKind(text)
  let yaml
  // Only OpenAPI in YAML needs the parser, so every other command works without an install.
  if (kind === 'openapi' && !/^\s*[{[]/.test(text)) {
    try { yaml = await import('yaml') } catch { console.error('Run "npm install" first to read YAML, or pass the document as JSON.'); return 2 }
  }
  const report = validate(text, { kind, yaml })
  if (report.score === null) { console.error('The file is empty.'); return 2 }
  if (options.fix) process.stdout.write(buildFix(text, { kind, yaml })?.content ?? text)
  else if (options.json) console.log(JSON.stringify(report, null, 2))
  else {
    console.log(`${KINDS[kind].label}: ${report.score}/100`)
    if (report.error) console.log(report.error)
    for (const check of report.checks) {
      if (check.status !== 'fail' && check.status !== 'warn') continue
      const at = check.lines.length ? ` (line ${check.lines.slice(0, 5).join(', ')})` : ''
      console.log(`  ${check.status}  ${check.label}${at}\n        ${check.detail}`)
    }
  }
  return report.score < min ? 1 : 0
}

function usage() {
  console.log('AgentReady.me — agent journey audits and verified fixes')
  console.log('')
  console.error('Usage: agentready scan <url> [--json] [--no-browser] [--publish-report]')
  console.error('       agentready report <report-id> [--json]')
  console.error('       agentready validate <file|-> [--kind llms|openapi|html] [--min <score>] [--fix] [--json]')
  console.error('')
  console.error('Scans stay private unless --publish-report is explicitly supplied.')
  console.error('validate runs offline and sends nothing.')
}

if (command === '--help' || command === '-h' || command === 'help') {
  usage()
} else if (command === '--version' || command === '-v') {
  console.log('0.2.0')
} else if (command === 'validate') {
  process.exitCode = await validateFile(args)
} else if (!['scan', 'report'].includes(command) || !url) {
  usage()
  process.exitCode = 2
} else {
  const endpoint = command === 'scan'
    ? `${baseUrl}/api/v1/scan`
    : `${baseUrl}/api/v1/report?id=${encodeURIComponent(url)}`
  const response = await fetch(endpoint, command === 'scan'
    ? { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ url, includePlaywright: !noBrowser, publishReport }) }
    : { headers: { accept: 'application/json' } })
  let payload
  try { payload = await response.json() } catch { payload = { error: `AgentReady returned HTTP ${response.status}` } }
  if (json) {
    console.log(JSON.stringify(payload, null, 2))
  } else if (response.ok) {
    if (command === 'scan') console.log(`${payload.url || url}: ${payload.score}/${payload.maxScore ?? 100}`)
    else console.log(`${payload.url || url}: ${payload.score}/${payload.maxScore ?? 100} (${payload.scannedAt || 'saved report'})`)
    if (payload.executiveSummary) console.log(payload.executiveSummary)
  } else {
    console.error(payload.detail || payload.error || `AgentReady returned HTTP ${response.status}`)
  }
  if (!response.ok) process.exitCode = 1
}
