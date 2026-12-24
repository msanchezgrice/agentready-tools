import { parse, stringify } from 'yaml'
import { KINDS, buildFix, validate } from '../src/validator.mjs'
import { SAMPLES } from '../src/samples.mjs'

const yaml = { parse, stringify }
const MAX = 500_000
const $ = (id) => document.getElementById(id)
const input = $('input'), editor = $('editor')
const own = { id: 'own', name: 'Paste your own', about: 'Up to 500 KB', files: [{ name: 'Your file', kind: '', text: '' }] }
const sites = [...SAMPLES.map((site) => ({ ...site, files: site.files.map((file) => ({ ...file })) })), own]
const state = { site: sites[0], file: sites[0].files[0], fix: null, at: null }

/** All page content is built with textContent, so pasted markup is never interpreted. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key === 'class') node.className = value
    else if (key === 'style') Object.assign(node.style, value)
    else node.setAttribute(key, value)
  }
  node.append(...children.filter((child) => child !== null && child !== undefined))
  return node
}

const PAINT = {
  llms: [[/^#{1,6} .*/, 'key'], [/^> .*/, 'dim'], [/https?:\/\/[^\s)]+/, 'str']],
  openapi: [[/^\s*(?:- )?"?[\w/{}$.-]+"?(?=\s*:)/, 'key'], [/"[^"]*"/, 'str']],
  html: [[/<\/?[a-zA-Z][\w-]*|\/?>/, 'key'], [/"[^"]*"/, 'str']],
}
function paintLine(line, kind) {
  const out = []
  let rest = line
  while (rest) {
    let best = null
    for (const [pattern, name] of PAINT[kind]) {
      if (pattern.source.startsWith('^') && rest !== line) continue
      const match = pattern.exec(rest)
      if (match?.[0] && (!best || match.index < best.index)) best = { index: match.index, text: match[0], name }
    }
    if (!best) { out.push(rest); break }
    if (best.index) out.push(rest.slice(0, best.index))
    out.push(el('span', { class: best.name }, best.text))
    rest = rest.slice(best.index + best.text.length)
  }
  return out
}
function paint(pre, gutter, text, kind, marked, name) {
  const lines = text.split('\n')
  const plain = lines.length > 3000 // Keeps typing responsive in very large files.
  pre.replaceChildren(...lines.map((line, index) => el('span', { class: `row${marked.has(index + 1) ? ` ${name}` : ''}` }, ...(plain || line.length > 2000 ? [line] : paintLine(line, kind)))))
  gutter.textContent = lines.map((_, index) => index + 1).join('\n')
}

function check(file) {
  if (file.text.length > MAX) return { kind: file.kind || 'llms', score: null, checks: [], error: 'This file is over 500 KB. Paste a smaller part of it.' }
  return validate(file.text, { kind: file.kind || undefined, yaml })
}

function jump(line) {
  const row = $('paint').children[line - 1]
  if (!row) return
  $('paint').querySelector('.at')?.classList.remove('at')
  row.classList.add('at')
  editor.scrollTo({ top: row.offsetTop - editor.clientHeight / 3, left: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  if (editor.getBoundingClientRect().top < 0) editor.scrollIntoView({ block: 'start' })
}

const WORD = { pass: 'Pass', warn: 'Partly', fail: 'Missing', na: 'Not used' }

function drawReport(report) {
  const box = $('report')
  if (report.score === null) {
    box.replaceChildren(el('div', { class: 'empty' }, el('strong', {}, report.error ? 'File too large' : 'Nothing to check yet'), report.error ?? 'Paste a file on the left. The format is detected for you, and the score updates as you type.'))
    return
  }
  const open = report.checks.filter((item) => item.status === 'fail' || item.status === 'warn')
    .sort((a, b) => (a.status === b.status ? b.weight - a.weight : a.status === 'fail' ? -1 : 1))
  const rest = report.checks.filter((item) => item.status === 'pass' || item.status === 'na')
  const scored = report.checks.filter((item) => item.status !== 'na')
  const verdict = report.error ? 'This file can’t be read' : open.length === 0 ? 'Nothing to fix' : `${open.length} of ${scored.length} checks need work`
  box.replaceChildren(
    el('div', { class: 'verdict' }, el('div', { class: 'score' }, String(report.score), el('small', {}, '/100')), el('p', {}, verdict)),
    ...(report.error ? [el('p', { class: 'finding' }, report.error)] : [
      el('div', { class: 'strip', 'aria-hidden': 'true' }, ...scored.map((item) => el('span', { class: item.status, style: { flex: String(item.weight) } }))),
      el('p', { class: 'legend' }, `Read as ${KINDS[report.kind].label}. Wider blocks are worth more points.`),
      el('ul', {}, ...open.map((item) => el('li', { class: 'finding' },
        el('header', {}, el('h3', {}, item.label), el('span', { class: `tag ${item.status}` }, WORD[item.status])),
        el('p', {}, item.detail),
        item.lines.length ? el('div', { class: 'lines' }, ...item.lines.slice(0, 6).map((line) => el('button', { type: 'button', onclick: () => jump(line) }, `Line ${line}`))) : null))),
      rest.length ? el('details', open.length ? {} : { open: '' }, el('summary', {}, `${rest.length} with nothing to fix`),
        el('ul', {}, ...rest.map((item) => el('li', {}, item.label, el('span', { class: `tag ${item.status}` }, WORD[item.status]))))) : null,
    ].filter(Boolean)),
  )
}

function drawFix(report) {
  state.fix = report.score === null || report.error ? null : buildFix(state.file.text, { kind: report.kind, yaml })
  if (state.fix && state.fix.added.length === 0) state.fix = null
  $('fix').hidden = !state.fix
  if (!state.fix) return
  const { added, content, manual, kind } = state.fix
  $('fix-note').textContent = `${added.length} changed or new ${added.length === 1 ? 'line is' : 'lines are'} marked. Facts only you know are left as TODO.`
  paint($('fix-code'), $('fix-gutter'), content.replace(/\n$/, ''), kind, new Set(added), 'new')
  $('manual').replaceChildren(...manual.map((item) => el('li', {}, item)))
}

function draw() {
  const { file, site } = state
  const report = check(file)
  paint($('paint'), $('gutter'), file.text.length > MAX ? '' : file.text, report.kind, new Set(report.checks.filter((item) => item.status === 'fail' || item.status === 'warn').flatMap((item) => item.lines)), 'hit')
  drawReport(report)
  drawFix(report)
  $('files').replaceChildren(...site.files.map((item) => {
    const score = item === file ? report.score : check(item).score
    return el('button', { type: 'button', 'aria-pressed': String(item === file), onclick: () => select(site, item) }, item.name, score === null ? null : el('i', { 'aria-label': `scores ${score}` }, String(score)))
  }))
  clearTimeout(draw.timer)
  draw.timer = setTimeout(() => { $('status').textContent = report.score === null ? '' : `Score ${report.score} out of 100` }, 700)
}

function select(site, file = site.files[0]) {
  const focused = document.activeElement?.closest('#files') ? 'files' : null
  Object.assign(state, { site, file })
  input.value = file.text
  editor.scrollTo(0, 0)
  $('kind-wrap').hidden = site !== own
  $('kind').value = file.kind
  for (const button of $('sites').children) button.setAttribute('aria-pressed', String(button.dataset.id === site.id))
  draw()
  // The file buttons are rebuilt on each draw, so put keyboard focus back.
  if (focused) $('files').children[site.files.indexOf(file)].focus()
}

async function copy(button, text) {
  const label = button.dataset.label ??= button.innerHTML
  let done = true
  try { await navigator.clipboard.writeText(text) } catch {
    const helper = el('textarea', { class: 'sr', 'aria-hidden': 'true' })
    helper.value = text
    document.body.append(helper)
    helper.select()
    done = document.execCommand('copy')
    helper.remove()
    button.focus()
  }
  button.textContent = done ? 'Copied' : 'Press Ctrl+C'
  $('status').textContent = done ? 'Copied' : 'Copy failed'
  clearTimeout(button.timer)
  button.timer = setTimeout(() => { button.innerHTML = label }, 1800)
}

$('sites').replaceChildren(...sites.map((site) => {
  const button = el('button', { type: 'button', onclick: () => { select(site); if (site === own) input.focus() } }, el('b', {}, site.name), el('span', {}, site.about))
  button.dataset.id = site.id
  return button
}))
let pending
input.addEventListener('input', () => {
  state.file.text = input.value
  clearTimeout(pending)
  // Paint at once so the text stays in step with the caret, then re-check after a pause.
  paint($('paint'), $('gutter'), input.value.length > MAX ? '' : input.value, state.file.kind || 'llms', new Set(), 'hit')
  pending = setTimeout(draw, 180)
})
$('kind').addEventListener('change', (event) => { state.file.kind = event.target.value; draw() })
$('copy').addEventListener('click', (event) => state.fix && copy(event.currentTarget, state.fix.content))
$('apply').addEventListener('click', () => {
  if (!state.fix) return
  state.file.text = state.fix.content
  select(state.site, state.file)
  $('validator').scrollIntoView({ block: 'start' })
  input.focus({ preventScroll: true })
})
for (const button of document.querySelectorAll('.copy-one')) button.addEventListener('click', () => copy(button, button.previousElementSibling.textContent))
// The check lists are long on a phone, so they start closed there.
if (matchMedia('(max-width: 48rem)').matches) for (const list of document.querySelectorAll('.rules details')) list.open = false
select(sites[0])
