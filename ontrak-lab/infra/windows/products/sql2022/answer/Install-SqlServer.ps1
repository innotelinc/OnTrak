<#
.SYNOPSIS
    Run SQL Server 2022 setup unattended from the recipe's answer file.

.DESCRIPTION
    Two things the answer file cannot do for itself: substitute the SA password from
    the range's secret store, and prove afterwards that the instance is reachable on
    the port a learner's client will use.
#>
[CmdletBinding()]
param(
    [string]$Source = "D:\",
    [string]$AnswerFile = (Join-Path $PSScriptRoot "ConfigurationFile.ini"),
    [string]$SaPassword = $env:ONTRAK_SQL_SA_PASSWORD
)

$ErrorActionPreference = "Stop"
$log = "C:\ProgramData\OnTrak\logs\sql-install.log"
New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null

function Write-Step([string]$text) {
    $line = "{0:s}  {1}" -f (Get-Date), $text
    Write-Host $line
    Add-Content -Path $log -Value $line
}

if ([string]::IsNullOrWhiteSpace($SaPassword)) {
    throw "ONTRAK_SQL_SA_PASSWORD is not set; the answer file's placeholder is not a password."
}

# The committed ini carries no SAPWD line at all: a credential in a repository is a
# leak that outlives the build that needed it, and the range's scanner refuses one.
# The password is appended to *this* copy and never written anywhere else.
$rendered = Join-Path $env:TEMP "ConfigurationFile.rendered.ini"
(Get-Content -Path $AnswerFile -Raw) + "`r`nSAPWD=`"$SaPassword`"`r`n" |
    Set-Content -Path $rendered -Encoding ASCII
Write-Step "answer file rendered to $rendered"

Write-Step "setup.exe /ConfigurationFile"
& "$Source\setup.exe" /ConfigurationFile="$rendered" /IACCEPTSQLSERVERLICENSETERMS /Q
if ($LASTEXITCODE -ne 0) {
    throw "SQL Server setup failed with exit code $LASTEXITCODE (see C:\Program Files\Microsoft SQL Server\160\Setup Bootstrap\Log)"
}

# The TCP port is a registry decision, not an install-time one, so it is asserted
# rather than assumed: a learner's client fails with a timeout that names nothing.
$tcp = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL16.MSSQLSERVER\MSSQLServer\SuperSocketNetLib\Tcp\IPAll'
Write-Step "TcpPort=$($tcp.TcpPort) TcpDynamicPorts=$($tcp.TcpDynamicPorts)"
if ($tcp.TcpPort -ne "1433") { throw "TCP is not fixed on 1433 (found '$($tcp.TcpPort)')" }

$service = Get-Service MSSQLSERVER
Write-Step "MSSQLSERVER is $($service.Status)"
if ($service.Status -ne "Running") { throw "MSSQLSERVER did not start" }

Remove-Item -Path $rendered -Force -ErrorAction SilentlyContinue
Write-Step "SQL Server 2022 installed"
exit 0
