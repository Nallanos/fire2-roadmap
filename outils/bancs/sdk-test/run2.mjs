import { Sandbox } from 'e2b'
const sbx = await Sandbox.create({ apiKey: 'x', apiUrl: 'http://127.0.0.1:38081', sandboxUrl: 'http://127.0.0.1:38081' })
try { const r = await sbx.commands.run('echo hello'); console.log('OK', JSON.stringify(r.stdout), r.exitCode) }
catch (e) { console.log('ERR', e.constructor.name, '|', e.message, '|', e.exitCode ?? '') }
process.exit(0)
