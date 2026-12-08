<#
  sync-web-assets.ps1 — copy packaged local forum assets into the Android app.

  No website hosting, publishing, repository checkout, or external downloads.
  Source: web/forum/
  Destination: app/src/main/assets/www/forum/
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$root   = $PSScriptRoot
$source = Join-Path $root 'web\forum'
$dest   = Join-Path $root 'app\src\main\assets\www\forum'

if (-not (Test-Path -LiteralPath $source)) { throw "Missing source folder: $source" }
if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }

New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item -Path (Join-Path $source '*') -Destination $dest -Recurse -Force

Write-Host "Copied local web assets to $dest"
