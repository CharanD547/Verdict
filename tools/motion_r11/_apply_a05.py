from pathlib import Path

here = Path(__file__).resolve().parent
body = (here / "_a05_body.py").read_text(encoding="utf-8")
target = here / "build.py"
s = target.read_text(encoding="utf-8")
start = s.index("# ═════════════════════════════ A05v2")
end = s.index('BUILDERS = {"a01v2"')
s = s[:start] + body + s[end:]
target.write_text(s, encoding="utf-8")
print("a05 replaced", len(s))
