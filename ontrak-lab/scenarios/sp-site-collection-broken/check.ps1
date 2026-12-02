# Grading. "Manageable again" is three facts: the farm, the page, and an
# administrator who exists — plus the members that a rebuild would have destroyed.
. "$PSScriptRoot\..\..\lib\OnTrak.Common.ps1"

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue
$url = 'http://sharepoint.ontrak.lab'
$approvedOwner = 'ONTRAK\Administrator'

# --- objective: farm-online ---------------------------------------------------
$farmOk = $false
$farmDetail = 'farm not readable'
try {
    $farm = Get-SPFarm -ErrorAction Stop
    $farmOk = ($farm.Status -eq 'Online')
    $farmDetail = 'farm status: ' + $farm.Status
} catch {
    $farmDetail = 'could not read the farm: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'farm-online' -Passed $farmOk -Detail $farmDetail

# --- objective: site-responds -------------------------------------------------
$httpOk = $false
$httpDetail = 'request not made'
try {
    $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 20 -ErrorAction Stop
    $httpOk = ($response.StatusCode -eq 200)
    $httpDetail = 'HTTP ' + $response.StatusCode
} catch {
    $httpDetail = 'request failed: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'site-responds' -Passed $httpOk -Detail $httpDetail

# --- objective: administrator-restored ----------------------------------------
$adminOk = $false
$adminDetail = 'site administration not readable'
try {
    $site = Get-SPSiteAdministration -Identity $url -ErrorAction Stop
    $adminOk = ($site.OwnerLoginName -eq $approvedOwner)
    $adminDetail = 'owner=' + $site.OwnerLoginName
} catch {
    $adminDetail = 'could not read site administration: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'administrator-restored' -Passed $adminOk `
    -Detail ("$adminDetail (approved: $approvedOwner)")

# --- objective: permissions-intact --------------------------------------------
$membersOk = $false
$membersDetail = 'members not readable'
try {
    $users = @(Get-SPUser -Web $url -ErrorAction Stop)
    # The collection must still have its people: a rebuild would leave one account.
    $membersOk = ($users.Count -ge 3)
    $membersDetail = 'site users: ' + $users.Count
} catch {
    $membersDetail = 'could not read site users: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'permissions-intact' -Passed $membersOk -Detail $membersDetail

Write-OnTrakReport
