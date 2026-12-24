// Serves the built page on localhost for review.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const port = Number(process.env.PORT || 4173)
createServer(async (req, res) => {
  if (new URL(req.url, 'http://localhost').pathname !== '/') { res.writeHead(404).end('Not found'); return }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(await readFile(new URL('../dist/index.html', import.meta.url)))
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
