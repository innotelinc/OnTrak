# Grading. The channel is the ticket, but a desk on the right channel with an
# enabled updater drifts again tomorrow — so that is graded too, and so is the
# application the user actually could not use.
. "$PSScriptRoot\..\..\lib\OnTrak.Common.ps1"

$key = 'HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration'

$config = $null
try { $config = Get-ItemProperty -Path $key -ErrorAction Stop } catch { }

# --- objective: channel-restored ---------------------------------------------
$channelOk = $false
$channelDetail = 'Click-to-Run configuration not readable'
if ($config) {
    $channelOk = ("$($config.CDNBaseUrl)" -match 'MonthlyEnterprise') -or
                 ("$($config.UpdateChannel)" -match 'MonthlyEnterprise')
    $channelDetail = "CDNBaseUrl=$($config.CDNBaseUrl)"
}
Add-OnTrakCheck -Objective 'channel-restored' -Passed $channelOk -Detail $channelDetail

# --- objective: updates-disabled ---------------------------------------------
$updatesOk = $false
$updatesDetail = 'update policy not readable'
if ($config) {
    $updatesOk = ("$($config.UpdatesEnabled)" -eq 'False') -or ("$($config.UpdatesEnabled)" -eq '0')
    $updatesDetail = "UpdatesEnabled=$($config.UpdatesEnabled)"
}
Add-OnTrakCheck -Objective 'updates-disabled' -Passed $updatesOk -Detail $updatesDetail

# --- objective: service-running ----------------------------------------------
$service = Get-Service -Name ClickToRunSvc -ErrorAction SilentlyContinue
$serviceOk = ($null -ne $service) -and ($service.Status -eq 'Running')
Add-OnTrakCheck -Objective 'service-running' -Passed $serviceOk `
    -Detail ('ClickToRunSvc: ' + $(if ($service) { $service.Status } else { 'not installed' }))

# --- objective: word-present --------------------------------------------------
$wordPath = 'C:\Program Files\Microsoft Office\root\Office16\WINWORD.EXE'
$wordOk = $false
$wordDetail = 'Word not found'
if (Test-Path $wordPath) {
    $version = ''
    if ($config) { $version = "$($config.VersionToReport)" }
    # Starting Word proves the click-to-run virtualisation is intact, not just the file.
    try {
        $proc = Start-Process -FilePath $wordPath -ArgumentList '/safe' -PassThru -WindowStyle Hidden
        Start-Sleep -Seconds 5
        $wordOk = -not $proc.HasExited
        if ($wordOk) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
        $wordDetail = "Word started; VersionToReport=$version"
    } catch {
        $wordDetail = 'Word did not start: ' + $_.Exception.Message
    }
}
Add-OnTrakCheck -Objective 'word-present' -Passed $wordOk -Detail $wordDetail

Write-OnTrakReport
