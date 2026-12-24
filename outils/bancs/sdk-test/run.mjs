import { Sandbox } from 'e2b'
const t0 = Date.now()
const sbx = await Sandbox.create({ apiKey: 'x', apiUrl: 'http://127.0.0.1:38081', sandboxUrl: 'http://127.0.0.1:38081' })
console.log('create ok', sbx.sandboxId, Date.now() - t0, 'ms')
const r = await sbx.commands.run('echo hello')
console.log('run', JSON.stringify(r.stdout), r.exitCode)
const w = await sbx.files.write('/home/user/a.txt', 'salut')
console.log('write', JSON.stringify(w))
console.log('kill', await sbx.kill())
