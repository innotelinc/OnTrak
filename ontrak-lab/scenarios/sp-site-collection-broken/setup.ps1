# The fault: the site collection's administrator is an account that no longer
# exists, and the web application's app pool was stopped. Both look like "the site
# is broken"; only one of them stops the page loading.
. "$PSScriptRoot\..\..\lib\OnTrak.Common.ps1"

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue
$url = 'http://sharepoint.ontrak.lab'

Write-OnTrakSetup 'clearing the site collection administrator'
try {
    Set-SPSiteAdministration -Identity $url -OwnerAlias '' -SecondaryOwnerAlias '' -ErrorAction Stop
} catch {
    Write-OnTrakSetup ('could not clear the owner: ' + $_.Exception.Message)
}

Write-OnTrakSetup 'stopping the web application app pool'
try {
    $app = Get-SPWebApplication -Identity $url -ErrorAction Stop
    Stop-WebAppPool -Name $app.ApplicationPool.Name -ErrorAction SilentlyContinue
} catch {
    Write-OnTrakSetup ('could not stop the app pool: ' + $_.Exception.Message)
}

Set-Content -Path 'C:\ProgramData\OnTrak\expected-sp.txt' -Value 'owner=ONTRAK\Administrator url=' + $url

Write-OnTrakSetupOk -Note 'sharepoint fault applied'
