from pathlib import Path

here = Path(__file__).resolve().parent
target = here / "build.py"
s = target.read_text(encoding="utf-8")
a01 = (here / "_a01_body.py").read_text(encoding="utf-8")
a02 = (here / "_a02_body.py").read_text(encoding="utf-8")

start = s.index("# ═════════════════════════════ A01v2")
mid = s.index("# ═════════════════════════════ A02")
end = s.index("# ═════════════════════════════ A05v2")
s = s[:start] + a01 + a02 + s[end:]
target.write_text(s, encoding="utf-8")
print("a01+a02 replaced", len(s))
