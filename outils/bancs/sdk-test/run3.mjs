import { Sandbox } from 'e2b'
const sbx = await Sandbox.create({ apiKey: 'x', apiUrl: 'http://127.0.0.1:38081', sandboxUrl: 'http://127.0.0.1:38081' })
const h = await sbx.commands.run('cat', { background: true, stdin: true })
console.log('pid', h.pid)
const input = sbx.commands.streamInput(h.pid)
await input.send('abc\n')
await input.close()
console.log('streamInput done')
process.exit(0)
