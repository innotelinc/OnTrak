<#
.SYNOPSIS
    Unattended SharePoint Server 2019 install, farm creation and first site.

.DESCRIPTION
    The three things SharePoint will not do unattended by itself: stage the
    prerequisites offline, create the configuration database, and create the site
    collection the graded scenario administers. Without the third, the install is
    "successful" and there is nothing to administer.
#>
[CmdletBinding()]
param(
    [string]$Source = "D:\",
    [string]$ConfigFile = (Join-Path $PSScriptRoot "config.xml"),
    [string]$DatabaseServer = "localhost",
    [string]$FarmPassphrase = $env:ONTRAK_SP_FARM_PASSPHRASE,
    [string]$SiteUrl = "http://sharepoint.ontrak.lab"
)

$ErrorActionPreference = "Stop"
$log = "C:\ProgramData\OnTrak\logs\sharepoint-install.log"
New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null

function Write-Step([string]$text) {
    $line = "{0:s}  {1}" -f (Get-Date), $text
    Write-Host $line
    Add-Content -Path $log -Value $line
}

if ([string]::IsNullOrWhiteSpace($FarmPassphrase)) {
    throw "ONTRAK_SP_FARM_PASSPHRASE is not set; a farm passphrase must come from the secret store."
}

# Offline prerequisites: the installer's default is to download, and a range has no
# internet. `\prerequisiteinstallerfiles\` is the layout the installer looks for.
$prereq = Join-Path $env:TEMP "sharepoint-prereq"
New-Item -ItemType Directory -Path $prereq -Force | Out-Null
Write-Step "staging prerequisites in $prereq"
if (-not (Test-Path (Join-Path $prereq "prerequisiteinstaller.exe"))) {
    throw "prerequisiteinstaller.exe is missing from $prereq — attach the prerequisites media"
}

Write-Step "prerequisites"
& (Join-Path $prereq "prerequisiteinstaller.exe") /unattended | Out-Null
if ($LASTEXITCODE -notin 0, 3010) { throw "prerequisites failed with exit code $LASTEXITCODE" }

$rendered = Join-Path $env:TEMP "sharepoint-config.rendered.xml"
Copy-Item -Path $ConfigFile -Destination $rendered -Force

# The product key is a command-line argument, not part of the answer file, so the
# committed config.xml carries no licence key at all.
$pidkey = $env:ONTRAK_SP_PIDKEY
if ([string]::IsNullOrWhiteSpace($pidkey)) {
    throw "ONTRAK_SP_PIDKEY is not set; SharePoint setup needs a product key."
}
Write-Step "setup.exe /config"
& (Join-Path $Source "setup.exe") /config $rendered /pidkey $pidkey | Out-Null
if ($LASTEXITCODE -notin 0, 3010) { throw "SharePoint setup failed with exit code $LASTEXITCODE" }

$psconfig = "C:\Program Files\Microsoft Office Server\root\bin\psconfig.exe"
Write-Step "psconfig: create the configuration database"
& $psconfig -cmd configdb create `
    server=$DatabaseServer `
    database=SharePoint_Config `
    user=NT AUTHORITY\SYSTEM `
    passphrase=$FarmPassphrase `
    admincontent=$DatabaseServer
if ($LASTEXITCODE -ne 0) { throw "psconfig configdb failed with exit code $LASTEXITCODE" }

Write-Step "psconfig: finish the farm"
& $psconfig -cmd adminvs provision -port 8080
& $psconfig -cmd services install
if ($LASTEXITCODE -ne 0) { throw "psconfig services install failed with exit code $LASTEXITCODE" }

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue
Write-Step "creating the first site collection at $SiteUrl"
New-SPSite -Url $SiteUrl -OwnerAlias "ONTRAK\Administrator" -Template "STS#3" -Name "OnTrak Lab" | Out-Null

$farm = Get-SPFarm
Write-Step "farm status: $($farm.Status)"
if ($farm.Status -ne "Online") { throw "the farm did not come online" }

Write-Step "SharePoint Server 2019 installed"
exit 0
