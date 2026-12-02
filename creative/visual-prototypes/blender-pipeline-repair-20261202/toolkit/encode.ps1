<#
.SYNOPSIS
  Encode a rendered PNG sequence into muted web-ready MP4 (H.264 yuv420p) and WebM (VP9).
  Verifies frame sequence count, runs ffmpeg, probes outputs with ffprobe, and writes a JSON manifest.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$InputDir,
    [Parameter(Mandatory = $true)]
    [string]$OutPrefix,
    [string]$Pattern = "frame_%04d.png",
    [string]$Glob = "frame_*.png",
    [int]$StartNumber = 1,
    [int]$Fps = 24,
    [int]$ExpectedFrames = 0,
    [int]$CrfMp4 = 18,
    [string]$PresetMp4 = "slow",
    [int]$CrfWebm = 28,
    [string]$FfmpegExe = "",
    [string]$FfprobeExe = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Resolve-Bin([string]$Explicit, [string]$Name) {
    if ($Explicit) {
        if (-not (Test-Path $Explicit)) { throw "$Name not found at explicit path: $Explicit" }
        return (Resolve-Path $Explicit).Path
    }
    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    throw "$Name executable not found on PATH."
}

$Ffmpeg = Resolve-Bin $FfmpegExe "ffmpeg"
$Ffprobe = Resolve-Bin $FfprobeExe "ffprobe"

if (-not (Test-Path $InputDir)) {
    throw "Input directory does not exist: $InputDir"
}

$Frames = @(Get-ChildItem -Path $InputDir -Filter $Glob | Sort-Object Name)
if ($Frames.Count -eq 0) {
    throw "No frames matching '$Glob' found in $InputDir"
}
if ($ExpectedFrames -gt 0 -and $Frames.Count -lt $ExpectedFrames) {
    throw "Incomplete frame sequence in ${InputDir}: expected >= $ExpectedFrames, found $($Frames.Count)"
}

$OutDir = Split-Path -Parent $OutPrefix
if ($OutDir -and -not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
}

$InputSpec = Join-Path $InputDir $Pattern
$Mp4Path = "$OutPrefix.mp4"
$WebmPath = "$OutPrefix.webm"
$ManifestPath = "$OutPrefix-encode-manifest.json"

Write-Host "Encoding $($Frames.Count) frames ($Fps fps) via $Ffmpeg"
Write-Host "  -> MP4  : $Mp4Path (libx264, yuv420p, CRF $CrfMp4, preset $PresetMp4)"
& $Ffmpeg -y -hide_banner -loglevel warning `
    -framerate $Fps -start_number $StartNumber -i $InputSpec `
    -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" `
    -c:v libx264 -preset $PresetMp4 -crf $CrfMp4 -pix_fmt yuv420p `
    -movflags +faststart -g $Fps -an $Mp4Path
if ($LASTEXITCODE -ne 0) { throw "ffmpeg H.264 encode failed (exit $LASTEXITCODE)" }

Write-Host "  -> WebM : $WebmPath (libvpx-vp9, yuv420p, CRF $CrfWebm)"
& $Ffmpeg -y -hide_banner -loglevel warning `
    -framerate $Fps -start_number $StartNumber -i $InputSpec `
    -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" `
    -c:v libvpx-vp9 -crf $CrfWebm -b:v 0 -pix_fmt yuv420p `
    -g $Fps -row-mt 1 -deadline good -an $WebmPath
if ($LASTEXITCODE -ne 0) { throw "ffmpeg VP9 encode failed (exit $LASTEXITCODE)" }

$Outputs = @{}
foreach ($pair in @(@{ Key = "mp4"; Path = $Mp4Path }, @{ Key = "webm"; Path = $WebmPath })) {
    $p = $pair.Path
    if (-not (Test-Path $p)) { throw "Missing encoded file: $p" }
    $item = Get-Item $p
    if ($item.Length -lt 4096) { throw "Encoded file suspiciously small ($($item.Length) bytes): $p" }
    $probeRaw = & $Ffprobe -v error -show_entries "stream=codec_name,codec_type,pix_fmt,width,height,r_frame_rate,nb_frames:format=duration,size" -of json $p
    if ($LASTEXITCODE -ne 0) { throw "ffprobe failed on $p" }
    $probe = $probeRaw | ConvertFrom-Json
    $audioStreams = @($probe.streams | Where-Object { $_.codec_type -eq "audio" })
    if ($audioStreams.Count -gt 0) { throw "Unexpected audio stream found in muted output: $p" }
    $v = @($probe.streams | Where-Object { $_.codec_type -eq "video" })[0]
    $Outputs[$pair.Key] = [ordered]@{
        path         = $item.FullName
        bytes        = $item.Length
        codec        = $v.codec_name
        pix_fmt      = $v.pix_fmt
        width        = [int]$v.width
        height       = [int]$v.height
        r_frame_rate = $v.r_frame_rate
        duration_sec = [double]$probe.format.duration
    }
}

$Manifest = [ordered]@{
    generated_utc  = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")
    input_dir      = (Resolve-Path $InputDir).Path
    frame_count    = $Frames.Count
    fps            = $Fps
    mp4_crf        = $CrfMp4
    webm_crf       = $CrfWebm
    ffmpeg         = $Ffmpeg
    ffprobe        = $Ffprobe
    outputs        = $Outputs
}
$Manifest | ConvertTo-Json -Depth 6 | Set-Content -Path $ManifestPath -Encoding UTF8
Write-Host "ENCODE_OK -> $ManifestPath"
