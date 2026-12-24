from e2b import Sandbox
s = Sandbox.connect("iabc123", api_key="x", api_url="http://127.0.0.1:38081", sandbox_url="http://127.0.0.1:38081")
print("py connect+run", s.commands.run("echo hello").exit_code)
