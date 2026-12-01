# Digitech Robotics ERP - eSSL Biometric Attendance Sync Agent (Windows PowerShell)
# Zero extra dependencies required - uses built-in Windows .NET & PowerShell.

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ConfigFile = Join-Path $ScriptDir "config.json"
$StateFile = Join-Path $ScriptDir "last_sync.txt"

function Load-Config {
    if (-not (Test-Path $ConfigFile)) {
        Write-Host "[ERROR] Configuration file not found at: $ConfigFile" -ForegroundColor Red
        exit 1
    }
    return Get-Content -Path $ConfigFile -Raw | ConvertFrom-Json
}

function Get-LastSyncTime {
    if (Test-Path $StateFile) {
        $val = (Get-Content -Path $StateFile -Raw).Trim()
        if ($val) { return $val }
    }
    return (Get-Date).ToString("yyyy-MM-dd 00:00:00")
}

function Set-LastSyncTime([string]$timestampStr) {
    Set-Content -Path $StateFile -Value $timestampStr -NoNewline
}

function Send-PunchesToErp($erpUrl, $apiKey, $punches) {
    if (-not $punches -or $punches.Count -eq 0) { return $true }

    # Ensure JSON always serializes punches as an array even when count is 1
    $payloadObj = @{ punches = @($punches) }
    $jsonBody = $payloadObj | ConvertTo-Json -Depth 4
    if ($punches.Count -eq 1 -and $jsonBody -notmatch '"punches"\s*:\s*\[') {
        $singleItemJson = ($punches[0] | ConvertTo-Json -Depth 4)
        $jsonBody = "{`"punches`": [$singleItemJson]}"
    }

    $headers = @{
        "x-api-key"  = $apiKey
        "User-Agent" = "Digitech-eSSL-Agent/2.0-PS"
    }

    try {
        $response = Invoke-RestMethod -Uri $erpUrl -Method Post -Headers $headers -ContentType "application/json" -Body $jsonBody -TimeoutSec 20
        $timeNow = (Get-Date).ToString("HH:mm:ss")
        Write-Host "[$timeNow] [SUCCESS] Synced $($punches.Count) punch(es) to Digitech ERP." -ForegroundColor Green
        return $true
    }
    catch {
        $timeNow = (Get-Date).ToString("HH:mm:ss")
        Write-Host "[$timeNow] [ERROR] Could not send punches to ERP ($erpUrl): $($_.Exception.Message)" -ForegroundColor Red
        if ($_.ErrorDetails -and $_.ErrorDetails.Message) {
            Write-Host "   Details: $($_.ErrorDetails.Message)" -ForegroundColor DarkRed
        }
        return $false
    }
}

function Fetch-PunchesFromMssql($dbCfg, $lastSyncTime) {
    $server = if ($dbCfg.server) { $dbCfg.server } else { ".\SQLEXPRESS" }
    $dbName = if ($dbCfg.databaseName) { $dbCfg.databaseName } else { "etimetracklite1" }
    $user = $dbCfg.user
    $pwd = $dbCfg.password

    if ($user -and $pwd -and $pwd -ne "your_sql_password_here") {
        $connStr = "Server=$server;Database=$dbName;User Id=$user;Password=$pwd;TrustServerCertificate=True;Connection Timeout=10;"
    }
    else {
        $connStr = "Server=$server;Database=$dbName;Integrated Security=True;TrustServerCertificate=True;Connection Timeout=10;"
    }

    $punches = New-Object System.Collections.ArrayList
    $maxTime = $lastSyncTime

    $conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
    try {
        $conn.Open()

        # eTimeTrackLite uses DeviceLogs or monthly DeviceLogs_M_YYYY / DeviceLogs_MM_YYYY
        $now = Get-Date
        $candidateTables = @(
            "DeviceLogs",
            "DeviceLogs_$($now.Month)_$($now.Year)",
            "DeviceLogs_$($now.ToString('MM'))_$($now.Year)"
        )

        $tableName = $null
        foreach ($tbl in $candidateTables) {
            $chkCmd = $conn.CreateCommand()
            $chkCmd.CommandText = "SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = @tbl"
            $chkCmd.Parameters.AddWithValue("@tbl", $tbl) | Out-Null
            if ([int]$chkCmd.ExecuteScalar() -gt 0) {
                $tableName = $tbl
                break
            }
        }

        if (-not $tableName) {
            Write-Host "[WARNING] Could not find DeviceLogs table in database '$dbName'." -ForegroundColor Yellow
            return @{ Punches = @(); MaxTime = $maxTime }
        }

        $cmd = $conn.CreateCommand()
        $cmd.CommandText = "SELECT TOP 200 UserId, LogDate, Direction FROM [$tableName] WHERE LogDate > @lastSync ORDER BY LogDate ASC"
        $cmd.Parameters.AddWithValue("@lastSync", [datetime]::Parse($lastSyncTime)) | Out-Null

        $reader = $cmd.ExecuteReader()
        while ($reader.Read()) {
            $empId = $reader["UserId"].ToString().Trim()
            $logDate = [datetime]$reader["LogDate"]
            $direction = if ($reader["Direction"] -ne [DBNull]::Value -and $reader["Direction"].ToString().Trim()) {
                $reader["Direction"].ToString().Trim()
            }
            else {
                "IN"
            }

            $dateStr = $logDate.ToString("yyyy-MM-dd HH:mm:ss")
            $punches.Add(@{
                employeeId = $empId
                punchTime  = $dateStr
                direction  = $direction
            }) | Out-Null

            if ($dateStr -gt $maxTime) {
                $maxTime = $dateStr
            }
        }
        $reader.Close()
    }
    catch {
        Write-Host "[WARNING] MS SQL query error: $($_.Exception.Message)" -ForegroundColor Yellow
    }
    finally {
        if ($conn.State -eq "Open") { $conn.Close() }
    }

    return @{ Punches = $punches; MaxTime = $maxTime }
}

function Fetch-PunchesFromAccess($dbCfg, $lastSyncTime) {
    $mdbPath = if ($dbCfg.accessMdbPath) { $dbCfg.accessMdbPath } else { "C:\Program Files (x86)\eTimeTrackLite\eTimeTrackLite.mdb" }
    $connStr = "Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=$mdbPath;"

    $punches = New-Object System.Collections.ArrayList
    $maxTime = $lastSyncTime

    $conn = New-Object System.Data.Odbc.OdbcConnection($connStr)
    try {
        $conn.Open()
        $cmd = $conn.CreateCommand()
        $cmd.CommandText = "SELECT TOP 200 UserId, LogDate, Direction FROM DeviceLogs WHERE LogDate > ? ORDER BY LogDate ASC"
        $param = $cmd.Parameters.Add("@lastSync", [System.Data.Odbc.OdbcType]::DateTime)
        $param.Value = [datetime]::Parse($lastSyncTime)

        $reader = $cmd.ExecuteReader()
        while ($reader.Read()) {
            $empId = $reader["UserId"].ToString().Trim()
            $logDate = [datetime]$reader["LogDate"]
            $direction = if ($reader["Direction"] -ne [DBNull]::Value -and $reader["Direction"].ToString().Trim()) {
                $reader["Direction"].ToString().Trim()
            }
            else {
                "IN"
            }

            $dateStr = $logDate.ToString("yyyy-MM-dd HH:mm:ss")
            $punches.Add(@{
                employeeId = $empId
                punchTime  = $dateStr
                direction  = $direction
            }) | Out-Null

            if ($dateStr -gt $maxTime) {
                $maxTime = $dateStr
            }
        }
        $reader.Close()
    }
    catch {
        Write-Host "[WARNING] MS Access query error: $($_.Exception.Message)" -ForegroundColor Yellow
    }
    finally {
        if ($conn.State -eq "Open") { $conn.Close() }
    }

    return @{ Punches = $punches; MaxTime = $maxTime }
}

# ==============================================================================
# Main Loop
# ==============================================================================
Clear-Host
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "      Digitech Robotics ERP - eSSL Biometric Sync Agent           " -ForegroundColor Cyan
Write-Host "         (Built-in Windows PowerShell - No Python Needed)         " -ForegroundColor DarkCyan
Write-Host "==================================================================" -ForegroundColor Cyan

$config = Load-Config
$dbType = if ($config.database.type) { $config.database.type.ToLower() } else { "mssql" }
$interval = if ($config.syncIntervalSeconds) { [int]$config.syncIntervalSeconds } else { 60 }

Write-Host "• ERP Target Endpoint : $($config.erpUrl)"
Write-Host "• Sync Interval       : $interval seconds"
Write-Host "• Database Engine     : $($dbType.ToUpper())"
Write-Host "------------------------------------------------------------------"
Write-Host "Agent is running. Press Ctrl+C to stop.`n" -ForegroundColor Gray

while ($true) {
    $lastSync = Get-LastSyncTime
    $result = if ($dbType -eq "access") {
        Fetch-PunchesFromAccess $config.database $lastSync
    }
    else {
        Fetch-PunchesFromMssql $config.database $lastSync
    }

    $punches = $result.Punches
    $newestTime = $result.MaxTime
    $timeNow = (Get-Date).ToString("HH:mm:ss")

    if ($punches -and $punches.Count -gt 0) {
        Write-Host "[$timeNow] Found $($punches.Count) new punch(es) since $lastSync..." -ForegroundColor White
        $ok = Send-PunchesToErp $config.erpUrl $config.apiKey $punches
        if ($ok) {
            Set-LastSyncTime $newestTime
        }
    }
    else {
        Write-Host "`r[$timeNow] Checked. No new punches since $lastSync. Sleeping $($interval)s..." -NoNewline -ForegroundColor DarkGray
    }

    Start-Sleep -Seconds $interval
}
