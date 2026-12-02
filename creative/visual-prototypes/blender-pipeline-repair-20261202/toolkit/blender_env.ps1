<#
.SYNOPSIS
  Locate portable/system Blender, print version, and verify Cycles OptiX/CUDA GPU availability.
  Fails loudly with non-zero exit code if GPU backend is missing (no silent CPU fallback).
#>
[CmdletBinding()]
param(
    [ValidateSet("optix", "cuda", "gpu")]
    [string]$Require = "optix",
    [string]$Prefer = "RTX 5090",
    [string]$BlenderExe = "",
    [string]$PythonExe = "python",
    [string]$ReceiptPath = "",
    [switch]$Json
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ToolkitDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PyScript = Join-Path $ToolkitDir "blender_env.py"

$PyArgs = @($PyScript, "--require", $Require, "--prefer", $Prefer)
if ($BlenderExe) { $PyArgs += @("--blender", $BlenderExe) }
if ($ReceiptPath) { $PyArgs += @("--receipt", $ReceiptPath) }
if ($Json) { $PyArgs += "--json" }

& $PythonExe @PyArgs
if ($LASTEXITCODE -ne 0) {
    throw "blender_env verification failed (exit code $LASTEXITCODE)."
}
