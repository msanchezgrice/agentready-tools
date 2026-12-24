import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

const bin = fileURLToPath(new URL('../bin/agentready.mjs', import.meta.url))
function cli(args, { input = '', env = {} } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [bin, ...args], { env: { ...process.env, ...env } })
    let out = '', err = ''
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { err += chunk })
    child.on('close', (code) => resolve({ code, out, err }))
    child.stdin.end(input)
  })
}

test('validate reads stdin and prints JSON', async () => {
  const { code, out } = await cli(['validate', '-', '--json'], { input: '# Acme\n' })
  assert.equal(code, 0)
  const report = JSON.parse(out)
  assert.equal(report.kind, 'llms')
  assert.ok(report.score > 0 && report.score < 100)
})

test('validate --min fails the build below the threshold', async () => {
  assert.equal((await cli(['validate', '-', '--min', '90'], { input: '# Acme\n' })).code, 1)
  assert.equal((await cli(['validate', '-', '--min', '5'], { input: '# Acme\n' })).code, 0)
  assert.equal((await cli(['validate', '-', '--min', 'lots'], { input: '# Acme\n' })).code, 2)
})

test('validate --fix prints only the corrected file', async () => {
  const { out } = await cli(['validate', '-', '--fix'], { input: '# Acme\n' })
  assert.match(out, /^# Acme\n/)
})

test('validate reports a missing file and an unknown kind without a stack trace', async () => {
  const missing = await cli(['validate', 'nope.txt'])
  assert.equal(missing.code, 2)
  assert.doesNotMatch(missing.err, /at .*mjs/)
  assert.equal((await cli(['validate', '-', '--kind', 'pdf'], { input: 'x' })).code, 2)
})

test('scan and report still send the same requests', async () => {
  const seen = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      seen.push([req.method, req.url, body])
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ url: 'https://a.example', score: 71, maxScore: 100 }))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const env = { AGENTREADY_BASE_URL: `http://127.0.0.1:${server.address().port}/` }
  const scan = await cli(['scan', 'a.example', '--no-browser'], { env })
  const report = await cli(['report', 'id 1', '--json'], { env })
  server.close()
  assert.match(scan.out, /https:\/\/a\.example: 71\/100/)
  assert.equal(JSON.parse(report.out).score, 71)
  assert.deepEqual(seen, [
    ['POST', '/api/v1/scan', '{"url":"a.example","includePlaywright":false,"publishReport":false}'],
    ['GET', '/api/v1/report?id=id%201', ''],
  ])
})

test('help exits 0 and unknown commands exit 2', async () => {
  assert.equal((await cli(['--help'])).code, 0)
  assert.equal((await cli(['frobnicate'])).code, 2)
})
