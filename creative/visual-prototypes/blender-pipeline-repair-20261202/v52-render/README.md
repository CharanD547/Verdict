# Restore the V5.2 Blender scene

Run this command from this directory to join the three parts. It verifies the
original SHA-256 before creating the scene and refuses to replace an existing file.

```powershell
python -c "from pathlib import Path; import hashlib; name='suspended-estate-v52.blend'; data=b''.join(Path(f'{name}.part-{part:02}').read_bytes() for part in range(1,4)); assert hashlib.sha256(data).hexdigest() == 'f5fe18332c79579d1874ede8ea524426f1e909e2b526f2430512e9456461582d'; Path(name).open('xb').write(data)"
```
