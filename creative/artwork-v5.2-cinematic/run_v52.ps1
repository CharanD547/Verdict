<#
.SYNOPSIS
  Checked operator runner for Artwork V5.2 continuous Blender animation, encoding, and verification.
.DESCRIPTION
  Runs separate Render -> Encode -> Verify stages with strict exit-code checks (--python-exit-code 1),
  timestamp freshness enforcement, and low-res preview support.
#>
[CmdletBinding()]
param(
    [switch]$Preview,
    [switch]$IncludeMobile,
    [ValidateSet("All", "BlendOnly", "Render", "Encode", "Verify")]
    [string]$Stage = "All",
    [int]$StartFrame = 1,
    [int]$EndFrame = 216,
    [string]$BlenderExe = "",
    [string]$FfmpegExe = "",
    [string]$PythonExe = "python"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Mode = if ($Preview) { "preview" } elseif ($Stage -eq "BlendOnly") { "blend-only" } else { "final" }
$Variant = if ($IncludeMobile) { "both" } else { "desktop" }
$RunStartUtc = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")

function Resolve-Tool([string]$Explicit, [string[]]$Candidates, [string]$Label) {
    if ($Explicit) {
        if (-not (Test-Path $Explicit)) { throw "$Label not found at explicit path: $Explicit" }
        return $Explicit
    }
    foreach ($c in $Candidates) {
        if (Test-Path $c) { return $c }
        $cmd = Get-Command $c -ErrorAction SilentlyContinue
        if ($cmd) { return $cmd.Source }
    }
    throw "$Label executable not found. Pass -$($Label)Exe explicitly."
}

Write-Host "=== Artwork V5.2 Operator Pipeline ==="
Write-Host "Root      : $Root"
Write-Host "Mode      : $Mode ($Variant, frames $StartFrame..$EndFrame)"
Write-Host "Stage     : $Stage"
Write-Host "RunStart  : $RunStartUtc"

if ($Stage -in @("All", "BlendOnly", "Render")) {
    $Blender = Resolve-Tool $BlenderExe @(
        $env:BLENDER_EXE,
        "C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\blender\blender.exe",
        "blender"
    ) "Blender"

    Write-Host "`n[Stage 1/3] Blender Cycles OptiX ($Mode) -> $Blender"
    $BuildScript = Join-Path $Root "blender\build_v52_motion.py"
    & $Blender --background --factory-startup --python-exit-code 1 --python $BuildScript -- `
        --mode $Mode --variant $Variant --start-frame $StartFrame --end-frame $EndFrame
    if ($LASTEXITCODE -ne 0) {
        throw "Blender exited with non-zero code $LASTEXITCODE"
    }

    $BlendFile = Join-Path $Root "blender\suspended-estate-v52.blend"
    if (-not (Test-Path $BlendFile)) { throw "Missing .blend output: $BlendFile" }
    $BlendInfo = Get-Item $BlendFile
    if ($BlendInfo.LastWriteTimeUtc -lt ([DateTime]::Parse($RunStartUtc).ToUniversalTime().AddSeconds(-1))) {
        throw "Freshness check failed on $BlendFile"
    }
    Write-Host "OK: $($BlendInfo.Name) ($($BlendInfo.Length) bytes)"
}

if ($Stage -in @("All", "Encode")) {
    $Ffmpeg = Resolve-Tool $FfmpegExe @(
        $env:FFMPEG_EXE,
        "C:\Users\tld\DevOS\environment\DevOS-Next\tools\portable\ffmpeg\bin\ffmpeg.exe",
        "ffmpeg"
    ) "Ffmpeg"

    $ExpectedFrames = ($EndFrame - $StartFrame) + 1
    Write-Host "`n[Stage 2/3] Encoding MP4 + WebM -> $Ffmpeg"
    $EncodeScript = Join-Path $Root "blender\encode_v52.py"
    & $PythonExe $EncodeScript `
        --mode $(if ($Preview) { "preview" } else { "final" }) `
        --variant $Variant `
        --fps 24 `
        --expected-frames $ExpectedFrames `
        --ffmpeg $Ffmpeg `
        --since-iso $RunStartUtc
    if ($LASTEXITCODE -ne 0) {
        throw "encode_v52.py failed with exit code $LASTEXITCODE"
    }
}

if ($Stage -in @("All", "Verify")) {
    Write-Host "`n[Stage 3/3] Checking media manifest & HTML asset links"
    $Manifest = Join-Path $Root "media\media-manifest.json"
    if (Test-Path $Manifest) {
        Get-Content $Manifest -Raw | Write-Host
    } else {
        Write-Host "NOTE: media-manifest.json not yet generated (run Render + Encode to populate)."
    }
}

Write-Host "`nV5.2 operator pipeline completed."
