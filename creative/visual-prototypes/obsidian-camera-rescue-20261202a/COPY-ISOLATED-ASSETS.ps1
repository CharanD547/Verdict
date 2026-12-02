# Optional host-operator copy script to bundle read-only local binary assets directly inside
# C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\obsidian-camera-rescue-20261202a\
# Note: Sandbox shell execution denied filesystem writes under mortgage\, so index.html / three-scene.js / style.css
# include verified relative fallbacks to ../grand-prix-20261202a/rounds/round-1-c01/ and ../../artwork-v4/.

$dst = "C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\obsidian-camera-rescue-20261202a"
$src = "C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\grand-prix-20261202a\rounds\round-1-c01"
$evid = "C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\rescue-evidence"

New-Item -ItemType Directory -Force "$dst\assets\fonts","$dst\assets\rendered","$dst\evidence" | Out-Null
Copy-Item "$src\assets\obsidian-travertine-arrestor.glb" "$dst\assets\obsidian-travertine-arrestor.glb" -Force
Copy-Item "$src\assets\fonts\*.woff2","$src\assets\fonts\OFL-*.txt" "$dst\assets\fonts\" -Force
Copy-Item "C:\Users\tld\DevOS\projects\mortgage\artwork-v4\direction-a\hero-desktop-clean.png" "$dst\assets\rendered\v4-hero-desktop-clean.png" -Force
Copy-Item "$evid\*.png" "$dst\evidence\" -Force
