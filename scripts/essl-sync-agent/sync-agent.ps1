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

function Fetch-PunchesFromMssql($dbCfg, $lastSyncTime, $locationName) {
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
            $punchObj = @{
                employeeId = $empId
                punchTime  = $dateStr
                direction  = $direction
            }
            if ($locationName) { $punchObj.location = $locationName }
            $punches.Add($punchObj) | Out-Null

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

function Fetch-PunchesFromAccess($dbCfg, $lastSyncTime, $locationName) {
    $mdbPath = if ($dbCfg.accessMdbPath) { $dbCfg.accessMdbPath } else { "C:\Program Files (x86)\essl\eTimeTrackLite\eTimeTrackLite1.mdb" }
    $punches = New-Object System.Collections.ArrayList
    $maxTime = $lastSyncTime

    if (-not (Test-Path $mdbPath)) {
        Write-Host "[WARNING] Access database file not found at: $mdbPath" -ForegroundColor Yellow
        return @{ Punches = $punches; MaxTime = $maxTime }
    }

    # Try built-in 32-bit Jet OLEDB first, then ACE OLEDB, then ODBC
    $providers = @(
        "Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$mdbPath;",
        "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=$mdbPath;"
    )

    $conn = $null
    $connected = $false
    $lastErr = ""

    foreach ($pStr in $providers) {
        try {
            $testConn = New-Object System.Data.OleDb.OleDbConnection($pStr)
            $testConn.Open()
            $conn = $testConn
            $connected = $true
            break
        }
        catch {
            $lastErr = $_.Exception.Message
            if ($testConn) { $testConn.Dispose() }
        }
    }

    if (-not $connected) {
        Write-Host "[WARNING] MS Access connection error: $lastErr" -ForegroundColor Yellow
        Write-Host "   Tip: Ensure you launch via run-sync.bat (uses 32-bit PowerShell for .mdb support)." -ForegroundColor DarkYellow
        return @{ Punches = $punches; MaxTime = $maxTime }
    }

    try {
        # Discover existing DeviceLogs tables in the .mdb database
        $schemaTbl = $conn.GetOleDbSchemaTable([System.Data.OleDb.OleDbSchemaGuid]::Tables, $null)
        $allTables = @()
        foreach ($r in $schemaTbl.Rows) {
            if ($r["TABLE_TYPE"] -eq "TABLE") {
                $allTables += $r["TABLE_NAME"].ToString()
            }
        }

        $now = Get-Date
        $candidateTables = @(
            "DeviceLogs_$($now.Month)_$($now.Year)",
            "DeviceLogs_$($now.ToString('MM'))_$($now.Year)",
            "DeviceLogs"
        )

        $tableName = $null
        foreach ($cand in $candidateTables) {
            $match = $allTables | Where-Object { $_ -ieq $cand } | Select-Object -First 1
            if ($match) {
                $tableName = $match
                break
            }
        }

        if (-not $tableName) {
            Write-Host "[WARNING] Could not find DeviceLogs table inside '$mdbPath'." -ForegroundColor Yellow
            return @{ Punches = $punches; MaxTime = $maxTime }
        }

        $cmd = $conn.CreateCommand()
        $lastSyncDt = [datetime]::Parse($lastSyncTime)
        $accessDateLiteral = "#" + $lastSyncDt.ToString("MM/dd/yyyy HH:mm:ss") + "#"
        $cmd.CommandText = "SELECT TOP 200 UserId, LogDate, Direction FROM [$tableName] WHERE LogDate > $accessDateLiteral ORDER BY LogDate ASC"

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
            $punchObj = @{
                employeeId = $empId
                punchTime  = $dateStr
                direction  = $direction
            }
            if ($locationName) { $punchObj.location = $locationName }
            $punches.Add($punchObj) | Out-Null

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
        if ($conn -and $conn.State -eq "Open") { $conn.Close() }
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
$locationName = if ($config.location) { $config.location.ToString().Trim() } else { "SB Road Office" }

Write-Host "• ERP Target Endpoint : $($config.erpUrl)"
Write-Host "• Office Location     : $locationName"
Write-Host "• Sync Interval       : $interval seconds"
Write-Host "• Database Engine     : $($dbType.ToUpper())"
Write-Host "------------------------------------------------------------------"
Write-Host "Agent is running. Press Ctrl+C to stop.`n" -ForegroundColor Gray

while ($true) {
    $lastSync = Get-LastSyncTime
    $result = if ($dbType -eq "access") {
        Fetch-PunchesFromAccess $config.database $lastSync $locationName
    }
    else {
        Fetch-PunchesFromMssql $config.database $lastSync $locationName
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
