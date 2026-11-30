param(
    [ValidateRange(1, 65535)][int]$Port = 4200,
    [switch]$Check
)

$ErrorActionPreference = 'Stop'
$selectedNode = $null
$selectedVersion = $null
foreach ($candidate in @(Get-Command node -All -CommandType Application | Select-Object -ExpandProperty Source -Unique)) {
    $versionText = & $candidate --version
    if ($LASTEXITCODE -ne 0 -or $versionText -notmatch '^v(\d+\.\d+\.\d+)$') { continue }
    $version = [Version]$Matches[1]
    if (($version.Major -eq 22 -and $version -ge [Version]'22.22.3') -or
        ($version.Major -eq 24 -and $version -ge [Version]'24.15.0') -or $version.Major -ge 26) {
        $selectedNode = $candidate
        $selectedVersion = $versionText
        break
    }
}
if (!$selectedNode) { throw 'Instala Node 22.22.3+, 24.15+ o 26+ y vuelve a ejecutar este comando.' }
Write-Output ('Node seleccionado: ' + $selectedVersion)
if ($Check) { return }
$cliPath = Join-Path $PSScriptRoot 'node_modules/@angular/cli/bin/ng.js'
if (!(Test-Path -LiteralPath $cliPath)) { throw 'Faltan las dependencias del frontend. Ejecuta npm ci en front con un Node compatible.' }
$originalPath = $env:PATH
Push-Location -LiteralPath $PSScriptRoot
try {
    $env:PATH = (Split-Path -Parent $selectedNode) + ';' + $env:PATH
    & $selectedNode $cliPath serve --port $Port
} finally {
    $env:PATH = $originalPath
    Pop-Location
}
