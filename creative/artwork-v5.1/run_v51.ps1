<#
.SYNOPSIS
  Unified operator execution script for Artwork V5.1 (The Suspended Estate).
  Separates Stage 1 (Blender RTX OptiX clean renders) and Stage 2 (Playwright hero composition)
  with explicit exit-code checks and exact output verification.
#>
$ErrorActionPreference = "Stop"

$MortgageRoot = "C:\Users\tld\DevOS\projects\mortgage"
$V51Dir       = Join-Path $MortgageRoot "artwork-v5.1"
$DirB         = Join-Path $V51Dir "direction-b"
$BlenderExe   = "C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe"
$PyExe        = "C:\Users\tld\DevOS\runtime\windows\python\Scripts\python.exe"

if (-not (Test-Path $BlenderExe)) { throw "Missing Blender executable: $BlenderExe" }
if (-not (Test-Path $PyExe))      { throw "Missing DevOS Python runtime: $PyExe" }

Write-Host "=== Stage 1: Blender Cycles OptiX Rendering (clean artwork + storyboard stills) ==="
& $BlenderExe --background --factory-startup --python (Join-Path $DirB "build_v51.py") -- all
if ($LASTEXITCODE -ne 0) {
    throw "Stage 1 failed: Blender exited with code $LASTEXITCODE"
}

$Stage1Outputs = @(
    "suspended-estate-v51.blend",
    "hero-desktop-clean.png",
    "hero-mobile-clean.png",
    "macro-01-policy-gate.png",
    "storyboard-01-foundation.png",
    "storyboard-02-assembly.png",
    "storyboard-03-evidence-verification.png",
    "storyboard-04-interrupted-release.png",
    "storyboard-05-hero-settle.png",
    "storyboard-06-audit-transition.png"
)
foreach ($f in $Stage1Outputs) {
    $p = Join-Path $DirB $f
    if (-not (Test-Path $p)) { throw "Stage 1 missing expected output: $p" }
}
Write-Host "Stage 1 verified: all 10 clean Blender outputs present."

Write-Host "=== Stage 2: Playwright Typeset Hero Composition (2880x1800 & 780x1688) ==="
& $PyExe (Join-Path $DirB "compose_v51.py")
if ($LASTEXITCODE -ne 0) {
    throw "Stage 2 failed: compose_v51.py exited with code $LASTEXITCODE"
}

$Stage2Outputs = @("hero-desktop.png", "hero-mobile.png")
foreach ($f in $Stage2Outputs) {
    $p = Join-Path $DirB $f
    if (-not (Test-Path $p)) { throw "Stage 2 missing expected output: $p" }
}
Write-Host "Stage 2 verified: hero-desktop.png and hero-mobile.png composed cleanly."
Write-Host "Open $V51Dir\index.html over local HTTP to inspect the interactive V5.1 motion & CTA prototype."
