# The fault: the firewall change replaced the relay with one that no longer exists,
# and left transport stopped. Two faults, because a learner who fixes only the
# connector has not finished the ticket.
. "$PSScriptRoot\..\..\lib\OnTrak.Common.ps1"

$relay = 'relay-decommissioned.ontrak.lab'

Write-OnTrakSetup "pointing the outbound connector at $relay"
try {
    Set-SendConnector -Identity 'Outbound to Internet' -SmartHosts $relay -SmartHostsPort 25 -ErrorAction Stop
} catch {
    # A rebuilt guest may not have the connector yet; create the broken shape rather
    # than failing the setup, so the scenario is still graded on the repair.
    New-SendConnector -Name 'Outbound to Internet' -AddressSpaces @('*') -SmartHosts $relay `
        -SmartHostsPort 25 -SourceTransportServers $env:COMPUTERNAME -ErrorAction SilentlyContinue | Out-Null
}

Write-OnTrakSetup 'stopping the Transport service'
Stop-Service -Name MSExchangeTransport -Force -ErrorAction SilentlyContinue

Write-OnTrakSetup 'setting the queue backlog expectation'
Set-Content -Path 'C:\ProgramData\OnTrak\expected-relay.txt' -Value 'smtp.ontrak.lab:25'

Write-OnTrakSetupOk -Note 'exchange fault applied'
