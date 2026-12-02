# The fault: a restore that stopped before WITH RECOVERY, plus a dynamic TCP port
# left behind by the same maintenance window. Two faults, graded separately.
. "$PSScriptRoot\..\..\lib\OnTrak.Common.ps1"

$backup = 'C:\ProgramData\OnTrak\sql\backup\ReportWarehouse.bak'

Write-OnTrakSetup 'leaving ReportWarehouse in RESTORING'
if (Test-Path $backup) {
    # RESTORE ... WITH NORECOVERY is exactly what an interrupted restore leaves.
    sqlcmd -S localhost -E -Q "RESTORE DATABASE ReportWarehouse FROM DISK='$backup' WITH REPLACE, NORECOVERY" | Out-Null
} else {
    sqlcmd -S localhost -E -Q "ALTER DATABASE ReportWarehouse SET OFFLINE WITH ROLLBACK IMMEDIATE" | Out-Null
}

Write-OnTrakSetup 'moving the instance to a dynamic TCP port'
$key = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL16.MSSQLSERVER\MSSQLServer\SuperSocketNetLib\Tcp\IPAll'
Set-ItemProperty -Path $key -Name TcpPort -Value ''
Set-ItemProperty -Path $key -Name TcpDynamicPorts -Value '51432'
Restart-Service -Name MSSQLSERVER -Force -ErrorAction SilentlyContinue

Write-OnTrakSetup 'recording the approved configuration'
Set-Content -Path 'C:\ProgramData\OnTrak\expected-sql.txt' -Value 'port=1433 database=ReportWarehouse'

Write-OnTrakSetupOk -Note 'sql fault applied'
