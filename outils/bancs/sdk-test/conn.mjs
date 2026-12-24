import { Sandbox } from 'e2b'
const o = { apiKey: 'x', apiUrl: 'http://127.0.0.1:38081', sandboxUrl: 'http://127.0.0.1:38081' }
const s = await Sandbox.connect('iabc123', o)
const r = await s.commands.run('echo hello'); console.log('js connect+run ok', r.exitCode)
process.exit(0)
