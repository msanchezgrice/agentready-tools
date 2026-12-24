// Builds one self-contained dist/index.html: styles, script and font are inlined.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import esbuild from 'esbuild'
import { CHECKS, KINDS } from '../src/validator.mjs'

const root = new URL('../', import.meta.url)
const read = (path, encoding = 'utf8') => readFile(new URL(path, root), encoding)
const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

const checkTables = () => Object.entries(CHECKS).map(([kind, checks]) => `
        <section class="rules" aria-labelledby="rules-${kind}">
          <details open>
          <summary><h3 id="rules-${kind}">${KINDS[kind].label}</h3></summary>
          <table>
            <thead><tr><th scope="col">Check</th><th scope="col">Based on</th><th scope="col" class="num">Points</th></tr></thead>
            <tbody>${checks.map((check) => `
              <tr><th scope="row">${escape(check.label)}<p>${escape(check.why)}</p></th><td>${escape(check.basis)}</td><td class="num">${check.weight}</td></tr>`).join('')}
            </tbody>
          </table>
          </details>
        </section>`).join('')

export async function build() {
  const [template, css, font, bundle] = await Promise.all([
    read('site/index.html'),
    read('site/styles.css'),
    read('site/fonts/recursive-latin.woff2', 'base64'),
    esbuild.build({ entryPoints: [fileURLToPath(new URL('site/app.mjs', root))], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, legalComments: 'none' }),
  ])
  const styles = await esbuild.transform(css.replace('{{FONT}}', `data:font/woff2;base64,${font}`), { loader: 'css', minify: true, legalComments: 'none' })
  const slots = {
    STYLES: styles.code.trim(),
    // Keeps any "</script" inside a string from ending the inline script.
    SCRIPT: bundle.outputFiles[0].text.trim().replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--'),
    CHECK_TABLES: checkTables(),
  }
  const html = template.replace(/\{\{([A-Z_]+)\}\}/g, (_, name) => slots[name] ?? `{{${name}}}`)
  await mkdir(new URL('dist/', root), { recursive: true })
  await writeFile(new URL('dist/index.html', root), html)
  return html
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = await build()
  console.log(`dist/index.html ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`)
}
