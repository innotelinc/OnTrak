<#
.SYNOPSIS
    Unattended Exchange Server 2019 install, as the range's builder runs it.

.DESCRIPTION
    Exchange has no answer file. `/mode:install` with a role list and the license
    switch is the unattended interface, and every decision the GUI would ask for is
    one of those switches — so the switches are the recipe's contract and this script
    is deliberately thin.

    Order matters and is the reason this is a script and not one command line:
    schema/AD preparation has to succeed before the install starts, and the install
    exits 0 having left a reboot pending.
#>
[CmdletBinding()]
param(
    [string]$Source = "D:\",
    [string]$OrganizationName = "OnTrak Lab",
    [switch]$SkipPrepare
)

$ErrorActionPreference = "Stop"
$log = "C:\ProgramData\OnTrak\logs\exchange-install.log"
New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null

function Write-Step([string]$text) {
    $line = "{0:s}  {1}" -f (Get-Date), $text
    Write-Host $line
    Add-Content -Path $log -Value $line
}

if (-not $SkipPrepare) {
    foreach ($mode in @("/PrepareSchema", "/PrepareAD", "/PrepareDomain")) {
        # `/IAcceptExchangeServerLicenseTerms` is required on every one of these in
        # 2019: the schema step is licensed work, not a pre-flight.
        Write-Step "Exchange setup $mode"
        & "$Source\Setup.exe" $mode "/OrganizationName:$OrganizationName" /IAcceptExchangeServerLicenseTerms_DiagnosticDataON
        if ($LASTEXITCODE -notin 0, 3010) {
            throw "$mode failed with exit code $LASTEXITCODE"
        }
    }
}

Write-Step "Exchange setup /mode:install"
& "$Source\Setup.exe" /mode:install `
    /roles:Mailbox `
    /IAcceptExchangeServerLicenseTerms_DiagnosticDataON `
    /EnableErrorReporting:No `
    /DoNotStartTransport:$false
if ($LASTEXITCODE -notin 0, 3010) {
    throw "Exchange install failed with exit code $LASTEXITCODE"
}

# The services are what a learner touches, so they are what the build proves.
foreach ($service in @("MSExchangeTransport", "MSExchangeIS", "MSExchangeFrontEndTransport")) {
    Set-Service -Name $service -StartupType Automatic
    Start-Service -Name $service
    $state = (Get-Service -Name $service).Status
    Write-Step "$service is $state"
    if ($state -ne "Running") { throw "$service did not start" }
}

Write-Step "Exchange 2019 installed; a reboot is pending but not required before use."
exit 0
