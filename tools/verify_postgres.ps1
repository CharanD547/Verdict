param(
    [string]$Python = '',
    [string]$Output = ''
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (!$Python) { $Python = Join-Path $repo '.venv\Scripts\python.exe' }
if (!$Output) { $Output = Join-Path $repo 'evidence\backend-audit\postgres-tests.xml' }
$dockerFolder = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin'
if (Test-Path -LiteralPath (Join-Path $dockerFolder 'docker.exe')) {
    $env:Path = "$dockerFolder;$env:Path"
}
$docker = (Get-Command docker.exe -ErrorAction Stop).Source
$name = 'mortgage-test-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$password = [Guid]::NewGuid().ToString('N')
$image = 'postgres:16-alpine@sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d'
$previous = $env:MORTGAGE_TEST_POSTGRES_URL
$code = 1

Push-Location -LiteralPath $repo
try {
    $argsForContainer = @('run', '--rm', '-d', '--name', $name, '-p', '127.0.0.1::5432',
                          '-e', 'POSTGRES_DB=mortgage_test', '-e', 'POSTGRES_USER=mortgage',
                          '-e', "POSTGRES_PASSWORD=$password", $image)
    $id = & $docker @argsForContainer
    if ($LASTEXITCODE -ne 0 -or !$id) { throw 'Could not start disposable PostgreSQL.' }
    $binding = (& $docker port $id '5432/tcp').Trim()
    if ($binding -notmatch '^127\.0\.0\.1:(\d+)$') { throw 'Expected a loopback-only database port.' }
    $env:MORTGAGE_TEST_POSTGRES_URL = "postgresql+psycopg://mortgage:$password@127.0.0.1:$($Matches[1])/mortgage_test"
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        & $docker exec $id pg_isready -h 127.0.0.1 -U mortgage -d mortgage_test *> $null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        Start-Sleep -Milliseconds 500
    }
    if (!$ready) { throw 'PostgreSQL did not become ready.' }
    & $docker exec $id postgres --version
    & $Python -m pytest -o junit_family=xunit1 "--junitxml=$Output"
    $code = $LASTEXITCODE
} finally {
    if ($null -eq $previous) {
        Remove-Item Env:MORTGAGE_TEST_POSTGRES_URL -ErrorAction SilentlyContinue
    } else {
        $env:MORTGAGE_TEST_POSTGRES_URL = $previous
    }
    if ($id -match '^[0-9a-f]{64}$') { & $docker rm -f $id | Out-Null }
    Pop-Location
}
exit $code
