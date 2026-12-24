// Faux serveur E2B minimal (API + envd) pour observer ce que le SDK envoie. Écoute 127.0.0.1 seulement.
import http from 'node:http'

const log = []
const PORT = 38081
function env(flag, obj) {
  const b = Buffer.from(JSON.stringify(obj))
  const h = Buffer.alloc(5)
  h[0] = flag
  h.writeUInt32BE(b.length, 1)
  return Buffer.concat([h, b])
}
const srv = http.createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = Buffer.concat(chunks)
  const hdr = Object.fromEntries(Object.entries(req.headers).filter(([k]) => /^(x-|e2b|authorization|content-type|connect|keepalive|user-agent|lang|package|browser|runtime|sdk)/i.test(k)))
  log.push({ m: req.method, url: req.url, hdr, body: body.length < 400 ? body.toString('latin1') : `<${body.length} bytes>` })
  if (req.method === 'POST' && req.url === '/v2/sandboxes') {
    res.writeHead(201, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ templateID: 'base', sandboxID: 'iabc123', clientID: 'local', envdVersion: process.env.ENVDV || '0.6.1', envdAccessToken: 'tok-secret' }))
  }
  if (req.method === 'POST' && /\/sandboxes\/[^/]+\/connect$/.test(req.url)) {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ templateID: 'base', sandboxID: 'iabc123', clientID: 'local', envdVersion: '0.6.1', envdAccessToken: 'tok-secret' }))
  }
  if (req.method === 'DELETE' && req.url.startsWith('/sandboxes/')) { res.writeHead(204); return res.end() }
  if (req.url === '/health') { res.writeHead(204); return res.end() }
  if (req.url === '/process.Process/StreamInput') {
    res.writeHead(200, { 'content-type': 'application/connect+json' })
    res.write(env(0, {})); res.write(env(2, {}))
    return res.end()
  }
  if (req.url === '/process.Process/Start') {
    res.writeHead(200, { 'content-type': 'application/connect+json' })
    res.write(env(0, { event: { start: { pid: 4242 } } }))
    res.write(env(0, { event: { data: { stdout: Buffer.from('hello\n').toString('base64') } } }))
    const mode = process.env.MODE || 'ok'
    if (mode === 'hang') { return }
    if (mode === 'abort') { return req.socket.destroy() }
    if (mode === 'noendframe') { res.write(env(0, { event: { end: { exitCode: 0, exited: true, status: 'exited' } } })); return res.end() }
    if (mode === 'endstreamerr') { res.write(env(2, { error: { code: 'unavailable', message: 'proxy: upstream gone' } })); return res.end() }
    if (mode === 'noendevent') { res.write(env(2, {})); return res.end() }
    if (mode === 'exit3') { res.write(env(0, { event: { end: { exitCode: 3, exited: true, status: 'exit status 3', error: 'exit status 3' } } })); res.write(env(2, {})); return res.end() }
    res.write(env(0, { event: { end: { exitCode: 0, exited: true, status: 'exited' } } }))
    res.write(env(2, {}))
    return res.end()
  }
  if (req.method === 'POST' && req.url.startsWith('/files')) {
    const u = new URL(req.url, 'http://x')
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify([{ path: u.searchParams.get('path'), name: 'a.txt', type: 'file' }]))
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ code: 404, message: 'nope' }))
})
srv.listen(PORT, '127.0.0.1')
process.on('SIGTERM', () => { console.log(JSON.stringify(log, null, 1)); process.exit(0) })
