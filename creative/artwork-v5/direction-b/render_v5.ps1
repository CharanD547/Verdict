# Operator execution script for Artwork V5 Direction B (run outside restricted sandbox)
$ErrorActionPreference = "Stop"

# 1. Recover workspace-refined screenshots into evidence/
Copy-Item "C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\screenshots-refined\*.png" `
  "C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-refined-20261201\evidence\" -Force

# 2. Render suspended-estate.blend, clean heroes, macro-01-policy-gate, and 6 storyboard stills on RTX 5090 OptiX
& "C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe" `
  --background --factory-startup --python "C:\Users\tld\DevOS\projects\mortgage\artwork-v5\direction-b\build_v5.py" -- all

# 3. Compose typeset desktop (2880x1800) and mobile (780x1688) hero stills
& "C:\Users\tld\DevOS\runtime\windows\python\Scripts\python.exe" `
  "C:\Users\tld\DevOS\projects\mortgage\artwork-v5\direction-b\compose_v5.py"
