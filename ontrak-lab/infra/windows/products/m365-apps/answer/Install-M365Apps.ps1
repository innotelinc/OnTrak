<#
.SYNOPSIS
    Install Microsoft 365 Apps for enterprise from the Office Deployment Tool.

.DESCRIPTION
    Click-to-Run is the one of the four products whose unattended install is the
    supported path rather than a workaround. The two things this script adds are the
    ones the XML cannot assert: that the build landed on the channel the XML asked
    for, and that the service a scenario restarts is actually there.
#>
[CmdletBinding()]
param(
    [string]$Archive = $env:ONTRAK_M365_MEDIA,
    [string]$ConfigFile = (Join-Path $PSScriptRoot "configuration.xml"),
    [string]$Cache = "C:\ProgramData\OnTrak\odt"
)

$ErrorActionPreference = "Stop"
$log = "C:\ProgramData\OnTrak\logs\m365-install.log"
New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Cache "Office") -Force | Out-Null

function Write-Step([string]$text) {
    $line = "{0:s}  {1}" -f (Get-Date), $text
    Write-Host $line
    Add-Content -Path $log -Value $line
}

# The ODT archive the operator supplies holds setup.exe plus the channel's binaries
# when it was prepared offline; `/download` then only fills gaps.
if (-not (Test-Path (Join-Path $Cache "setup.exe"))) {
    if ([string]::IsNullOrWhiteSpace($Archive) -or -not (Test-Path $Archive)) {
        throw "the Office Deployment Tool is not staged — set ONTRAK_M365_MEDIA to the ODT archive"
    }
    Write-Step "unpacking $Archive"
    Expand-Archive -Path $Archive -DestinationPath $Cache -Force
}

# The download step is the only one that wants egress. It is attempted and its
# failure tolerated when the cache already holds the binaries, which is the offline
# case a range is built for.
Write-Step "setup.exe /download"
& (Join-Path $Cache "setup.exe") /download $ConfigFile | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Step "download exited $LASTEXITCODE; continuing against the staged cache"
}

Write-Step "setup.exe /configure"
& (Join-Path $Cache "setup.exe") /configure $ConfigFile | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Office setup failed with exit code $LASTEXITCODE" }

$c2r = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration' -ErrorAction Stop
Write-Step "installed $($c2r.ProductReleaseIds) $($c2r.VersionToReport) from $($c2r.CDNBaseUrl)"

# The channel is the thing a desk gets asked about, so a build that landed on the
# wrong one fails here rather than in a scenario three weeks later.
if ($c2r.CDNBaseUrl -notmatch "MonthlyEnterprise") {
    throw "expected MonthlyEnterprise, installed channel is $($c2r.CDNBaseUrl)"
}

$service = Get-Service ClickToRunSvc
Write-Step "ClickToRunSvc is $($service.Status)"
if ($service.Status -ne "Running") { Start-Service ClickToRunSvc }

Write-Step "Microsoft 365 Apps installed"
exit 0
