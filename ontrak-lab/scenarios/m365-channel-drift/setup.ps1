# The fault: the desk was switched to the Insider channel and its updates turned
# back on. Both are one registry key apart from the fleet's build, which is exactly
# why the ticket is written from the user's symptom rather than the cause.
. "$PSScriptRoot\..\..\lib\OnTrak.Common.ps1"

$key = 'HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration'

Write-OnTrakSetup 'switching the desk to the Insider channel'
if (Test-Path $key) {
    Set-ItemProperty -Path $key -Name CDNBaseUrl -Value 'http://officecdn.microsoft.com/pr/5440fd1f-7ecb-4221-8110-145efaa6372f'
    Set-ItemProperty -Path $key -Name UpdateChannel -Value 'http://officecdn.microsoft.com/pr/5440fd1f-7ecb-4221-8110-145efaa6372f'
    Write-OnTrakSetup 'leaving the updater enabled'
    Set-ItemProperty -Path $key -Name UpdatesEnabled -Value 'True'
} else {
    Write-OnTrakSetup 'Click-to-Run is not installed on this guest'
}

Restart-Service -Name ClickToRunSvc -Force -ErrorAction SilentlyContinue
Set-Content -Path 'C:\ProgramData\OnTrak\expected-m365.txt' -Value 'channel=MonthlyEnterprise updates=FALSE'

Write-OnTrakSetupOk -Note 'm365 fault applied'
