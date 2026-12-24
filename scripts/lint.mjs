// Syntax-checks every source module. No linter dependency.
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
let failed = 0, count = 0
for (const dir of ['bin', 'src', 'site', 'scripts', 'test']) for (const name of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
  if (!name.endsWith('.mjs')) continue
  count++
  if (spawnSync(process.execPath, ['--check', `${dir}/${name}`], { stdio: 'inherit' }).status !== 0) failed++
}
console.log(`${count} modules checked, ${failed} with errors`)
process.exitCode = failed ? 1 : 0
