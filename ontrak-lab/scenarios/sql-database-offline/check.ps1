# Grading. The state of one database, the port clients use, and whether a read
# actually returns rows — three different failures a learner meets separately.
. "$PSScriptRoot\..\..\lib\OnTrak.Common.ps1"

# --- objective: service-running ----------------------------------------------
$service = Get-Service -Name MSSQLSERVER -ErrorAction SilentlyContinue
$serviceOk = ($null -ne $service) -and ($service.Status -eq 'Running')
Add-OnTrakCheck -Objective 'service-running' -Passed $serviceOk `
    -Detail ('MSSQLSERVER: ' + $(if ($service) { $service.Status } else { 'not installed' }))

# --- objective: database-online ----------------------------------------------
$stateOk = $false
$stateDetail = 'state not read'
try {
    $state = (sqlcmd -S localhost -E -h -1 -W -Q "SET NOCOUNT ON; SELECT state_desc FROM sys.databases WHERE name='ReportWarehouse'") -join ''
    $state = $state.Trim()
    $stateOk = ($state -eq 'ONLINE')
    $stateDetail = "ReportWarehouse state_desc=$state"
} catch {
    $stateDetail = 'could not read sys.databases: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'database-online' -Passed $stateOk -Detail $stateDetail

# --- objective: tcp-port ------------------------------------------------------
$portOk = $false
$portDetail = 'TCP settings not readable'
try {
    $key = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL16.MSSQLSERVER\MSSQLServer\SuperSocketNetLib\Tcp\IPAll'
    $tcp = Get-ItemProperty -Path $key -ErrorAction Stop
    $portOk = ("$($tcp.TcpPort)" -eq '1433') -and ([string]::IsNullOrEmpty("$($tcp.TcpDynamicPorts)"))
    $portDetail = "TcpPort=$($tcp.TcpPort) TcpDynamicPorts=$($tcp.TcpDynamicPorts)"
} catch {
    $portDetail = 'could not read the TCP key: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'tcp-port' -Passed $portOk -Detail $portDetail

# --- objective: query-works ---------------------------------------------------
$queryOk = $false
$queryDetail = 'query did not run'
try {
    $rows = (sqlcmd -S localhost -E -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM ReportWarehouse.dbo.FactSales") -join ''
    $count = 0
    $queryOk = [int]::TryParse($rows.Trim(), [ref]$count)
    $queryDetail = "FactSales rows: $rows"
} catch {
    $queryDetail = 'the report query failed: ' + $_.Exception.Message
}
Add-OnTrakCheck -Objective 'query-works' -Passed $queryOk -Detail $queryDetail

Write-OnTrakReport
