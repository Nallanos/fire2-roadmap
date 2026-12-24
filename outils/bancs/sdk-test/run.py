from e2b import Sandbox
s = Sandbox.create(api_key="x", api_url="http://127.0.0.1:38081", sandbox_url="http://127.0.0.1:38081")
print("create ok", s.sandbox_id)
r = s.commands.run("echo hello")
print("run", repr(r.stdout), r.exit_code)
print("write", s.files.write("/home/user/a.txt", "salut"))
print("kill", s.kill())
