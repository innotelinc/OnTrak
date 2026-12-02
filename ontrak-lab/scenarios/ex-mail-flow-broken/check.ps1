# Grading. Four independent facts: the service, the connector, the queue and an
# actual delivery. A learner can have three of them and still have a broken desk,
# which is why they are graded separately.
. "$PSScriptRoot\..\..\lib\OnTrak.Common.ps1"

$approvedHost = 'smtp.ontrak.lab'
$approvedPort = 25

# --- objective: transport-running --------------------------------------------
$transport = Get-Service -Name MSExchangeTransport -ErrorAction SilentlyContinue
$transportOk = ($null -ne $transport) -and ($transport.Status -eq 'Running')
Add-OnTrakCheck -Objective 'transport-running' -Passed $transportOk `
    -Detail ('MSExchangeTransport: ' + $(if ($transport) { $transport.Status } else { 'not installed' }))

# --- objective: connector-target ---------------------------------------------
$connectorOk = $false
$connectorDetail = 'no outbound send connector'
$connector = Get-SendConnector -ErrorAction SilentlyContinue | Where-Object { $_.AddressSpaces -contains '*' } | Select-Object -First 1
if ($connector) {
    $hosts = @($connector.SmartHosts)
    $port = [int]$connector.SmartHostsPort
    $connectorOk = ($hosts -contains $approvedHost) -and ($port -eq $approvedPort) -and $connector.Enabled
    $connectorDetail = "smarthosts=$($hosts -join ',') port=$port enabled=$($connector.Enabled)"
}
Add-OnTrakCheck -Objective 'connector-target' -Passed $connectorOk `
    -Detail ("$connectorDetail (approved: $approvedHost`:$approvedPort)")

# --- objective: queue-draining ------------------------------------------------
$queueOk = $false
$queueDetail = 'queue not readable'
try {
    $queues = Get-Queue -ErrorAction Stop
    $total = ($queues | Measure-Object -Property MessageCount -Sum).Sum
    if ($null -eq $total) { $total = 0 }
    # "Draining" is the realistic success: a relay that just came back still has the
    # backlog to deliver, so a hard requirement of zero would fail a correct repair.
    $queueOk = ($total -lt 50) -or (($queues | Where-Object { $_.Status -eq 'Retry' }).Count -eq 0)
    $queueDetail = "queued messages: $total"
} catch {
    $queueDetail = 'could not read the queue: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'queue-draining' -Passed $queueOk -Detail $queueDetail

# --- objective: mailflow-test -------------------------------------------------
$flowOk = $false
$flowDetail = 'mail-flow test not run'
try {
    $result = Test-Mailflow -TargetEmailAddress 'postmaster@ontrak.lab' -ErrorAction Stop
    $flowOk = [bool]$result.MailflowTestResult
    $flowDetail = 'delivered in ' + $result.MailflowTestLatency + 's'
} catch {
    $flowDetail = 'Test-Mailflow failed: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'mailflow-test' -Passed $flowOk -Detail $flowDetail

Write-OnTrakReport
