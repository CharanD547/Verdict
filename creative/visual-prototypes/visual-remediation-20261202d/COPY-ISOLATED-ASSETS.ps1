# Host-operator helper to copy read-only local binaries & scratch screenshots into visual-remediation-20261202d
$dst = "C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\visual-remediation-20261202d"
$srcC01 = "C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\grand-prix-20261202a\rounds\round-1-c01"
$evid = "C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\remediation-evidence"

New-Item -ItemType Directory -Force "$dst\assets\fonts","$dst\assets\rendered","$dst\evidence","$dst\cinematic" | Out-Null
Copy-Item "$srcC01\assets\obsidian-travertine-arrestor.glb" "$dst\assets\obsidian-travertine-arrestor.glb" -Force
Copy-Item "$srcC01\assets\fonts\*.woff2","$srcC01\assets\fonts\OFL-*.txt" "$dst\assets\fonts\" -Force
Copy-Item "C:\Users\tld\DevOS\projects\mortgage\artwork-v4\direction-a\hero-desktop-clean.png" "$dst\assets\rendered\v4-hero-desktop-clean.png" -Force
Copy-Item "$srcC01\assets\rendered\obsidian-travertine-arrestor.png" "$dst\assets\rendered\c01-cycles-reference.png" -Force
Copy-Item "$evid\*.png" "$dst\evidence\" -Force

# Optional host Blender OptiX render + 192f (8.0s @ 24fps) FFmpeg encode (blocked inside sandbox):
# C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe --background --factory-startup --python-exit-code 1 --python C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\visual-intelligence-20261202a\blender\export_closing_instrument_glb.py
# ffmpeg -y -framerate 24 -i "$dst\cinematic\frame_%04d.png" -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart "$dst\cinematic\closing-instrument-192f.mp4"
