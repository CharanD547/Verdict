[CmdletBinding()]
param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8787,
    [string]$ApiUrl = 'http://127.0.0.1:8000',
    [string]$WorkspaceUrl = '',
    [string]$CinematicUrl = '',
    [switch]$NoOpen,
    [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'
$harness = $PSScriptRoot
$mortgageRoot = Split-Path -Parent $harness
$harnessName = Split-Path -Leaf $harness
$python = $null

# Local read-only static server; no installation, downloads, or writes to existing worktrees.
foreach ($candidate in @('python', 'python3', 'py')) {
    $cmd = Get-Command $candidate -ErrorAction SilentlyContinue
    if ($cmd) { $python = $cmd.Source; break }
}
if (-not $python) { throw 'Python is required for the built-in local HTTP server; no installation will be attempted.' }

$api = $ApiUrl.TrimEnd('/')
if ($api -match '^[a-zA-Z][a-zA-Z0-9+.-]*://') {
    $u = [Uri]$api
    if ($u.UserInfo) { throw 'API URL must not contain credentials.' }
    if (-not $u.IsLoopback -and $u.Host -ne 'localhost') { throw 'API URL must be loopback/local only.' }
    if ($u.Scheme -notin @('http', 'https')) { throw 'API URL must be HTTP(S).' }
} else {
    throw 'API URL must include http:// or https:// and a loopback host.'
}

if (-not $WorkspaceUrl) { $WorkspaceUrl = "$api/workspace/" }
$harnessOrigin = "http://127.0.0.1:$Port"
if (-not $CinematicUrl) { $CinematicUrl = "$harnessOrigin/visual-prototypes/cinematic-product-sprint-20261202q/index.html" }

$query = 'api=' + [Uri]::EscapeDataString($api) + [char]38 + 'workspace=' + [Uri]::EscapeDataString($WorkspaceUrl) + [char]38 + 'cinematic=' + [Uri]::EscapeDataString($CinematicUrl)
$url = "$harnessOrigin/$harnessName/index.html?$query"

[pscustomobject]@{
    task = 'mortgage-integration-sprint-20261202s'
    harness = $url
    harness_static_root = $mortgageRoot
    api_url = $api
    workspace_url = $WorkspaceUrl
    cinematic_url = $CinematicUrl
    actual_workspace_hash = '#/ledger/loan-demo-001'
    backend_started = $false
    backend_modified = $false
    synthetic_only = $true
    production = $false
    funding = 'NEVER AVAILABLE'
    no_open = [bool]$NoOpen
    check_only = [bool]$CheckOnly
} | ConvertTo-Json -Depth 3

if ($CheckOnly) { exit 0 }

# `py` (Windows launcher) needs an explicit -3; `python`/`python3` do not.
$serverArgs = @('-m', 'http.server', [string]$Port, '--bind', '127.0.0.1', '--directory', $mortgageRoot)
if ((Split-Path -Leaf $python) -eq 'py.exe') { $serverArgs = @('-3') + $serverArgs }

$server = Start-Process -FilePath $python -ArgumentList $serverArgs -WindowStyle Hidden -PassThru
try {
    Start-Sleep -Milliseconds 600
    if ($server.HasExited) { throw "Local static server exited with code $($server.ExitCode)." }
    Write-Host "Local harness: $url"
    Write-Host 'Ctrl+C stops this launcher; stop the spawned local server separately if your shell leaves it running. No backend was started.'
    if (-not $NoOpen) { Start-Process $url }
    while (-not $server.HasExited) { Start-Sleep -Milliseconds 250 }
} finally {
    if (-not $server.HasExited) { Stop-Process -Id $server.Id -ErrorAction SilentlyContinue }
}
