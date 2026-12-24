import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import * as yaml from 'yaml'
import { build } from '../scripts/build.mjs'
import { CHECKS, validate } from '../src/validator.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const html = await build()

async function files(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(entry.name)) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await files(path))
    else if (!/\.(woff2|png)$/.test(entry.name)) out.push(path)
  }
  return out
}

test('no personal name or handle appears in any source, metadata or built file', async () => {
  // Assembled from parts so this file does not contain the strings it looks for.
  const personal = new RegExp([['mig', 'uel'], ['san', 'chez'], ['gri', 'ce\\b']].map((part) => part.join('')).join('|'), 'i')
  assert.doesNotMatch(html, personal)
  for (const path of await files(root)) assert.doesNotMatch(await readFile(path, 'utf8'), personal, path)
})

test('no consent popup, cookies, trackers or network calls ship in the page', () => {
  assert.doesNotMatch(html, /gdpr|cookie|consent banner/i)
  assert.doesNotMatch(html, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket\(/)
  // Script bodies hold the sample pages as strings, so only real markup is checked for external assets.
  const markup = html.replace(/(<script[^>]*>)[\s\S]*?<\/script>/g, '$1</script>')
  assert.doesNotMatch(markup, /<(script|img|iframe)[^>]+src=|<link[^>]+rel="stylesheet"|@import|url\((?!data:)/)
})

test('the page passes its own validator', () => {
  const report = validate(html, { kind: 'html', yaml })
  assert.deepEqual(report.checks.filter((check) => !['pass', 'na'].includes(check.status)), [])
})

test('every check is documented and no template slot is left over', () => {
  for (const check of Object.values(CHECKS).flat()) assert.ok(html.includes(check.label), check.label)
  assert.doesNotMatch(html, /\{\{[A-Z_]+\}\}/)
})

test('every public interface from the live developer page is still linked', () => {
  for (const path of ['/openapi.json', '/.well-known/api-catalog', '/.well-known/mcp.json', '/agents', '/agents.md', '/llms.txt', '/skills/agentready-audit/SKILL.md', '/methodology', '/deprecation-policy.md', '/privacy', '/terms', '/contact']) {
    assert.ok(html.includes(`href="https://www.agentready.me${path}"`), path)
  }
  assert.ok(html.includes('https://www.agentready.me/api/v1/scan'))
  assert.ok(html.includes('https://www.agentready.me/api/mcp'))
})
