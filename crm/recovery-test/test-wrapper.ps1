# Synthetic Windows-only runner test. Docker is mocked; no real database or network.
$ErrorActionPreference='Stop'
$sfTestRoot=Join-Path ([IO.Path]::GetTempPath()) ('foods-wrapper-fixture-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($sfTestRoot)
$sfArchive=Join-Path $sfTestRoot 'synthetic archive.dump'
[IO.File]::WriteAllBytes($sfArchive,[Text.Encoding]::ASCII.GetBytes('PGDMP-SYNTHETIC-ONLY'))
$sfSavedLocalAppData=$env:LOCALAPPDATA
$env:LOCALAPPDATA=$sfTestRoot
$global:SfDockerCalls=@()
$global:SfRemoteContext=$false
function global:docker {
    param([Parameter(ValueFromRemainingArguments=$true)][string[]]$DockerArguments)
    $global:LASTEXITCODE=0
    $global:SfDockerCalls+=,@($DockerArguments)
    if ($DockerArguments[2] -eq 'context') {
        if ($global:SfRemoteContext) { 'tcp://remote.invalid:2375' } else { 'npipe:////./pipe/dockerDesktopLinuxEngine' }
    } elseif ($DockerArguments[2] -eq 'info') { 'linux' }
    elseif ($DockerArguments[2] -eq 'run') {
        foreach ($required in @('--network','none','--read-only','--user','postgres','--cap-drop','ALL','no-new-privileges','--tmpfs','FOODS_ISOLATED_RESTORE=yes')) {
            if ($DockerArguments -notcontains $required) { throw ('Missing isolation: '+$required) }
        }
        if ($DockerArguments -contains '-p' -or $DockerArguments -contains '--privileged') { throw 'Unsafe container flag' }
        $sfMounts=@($DockerArguments | Where-Object { $_ -like 'type=bind,*' })
        if ($sfMounts.Count -ne 2 -or @($sfMounts | Where-Object { $_ -notlike '*,readonly' }).Count -ne 0) { throw 'Mounts must be read-only' }
        'FOODS_LOCAL_RESTORE_REPORT_BEGIN'
        '{"archive_restore_completed":true,"test_rows_rolled_back":true,"full_recovery_verified":false}'
        'FOODS_LOCAL_RESTORE_REPORT_END'
    }
}
try {
    & "$PSScriptRoot\Test-Foods-Recovery.ps1" -DumpPath $sfArchive
    $reports=@(Get-ChildItem -LiteralPath (Join-Path $sfTestRoot 'StaurusFoods\RecoveryReports') -Filter '*.json')
    if ($reports.Count -ne 1) { throw 'Expected exactly one report' }
    $report=Get-Content -Raw -LiteralPath $reports[0].FullName | ConvertFrom-Json
    if ($report.full_recovery_verified -ne $false -or $report.archive_sha256.Length -ne 64) { throw 'Incorrect recovery claims or archive hash' }
    if (@($global:SfDockerCalls | Where-Object { $_[2] -eq 'rm' }).Count -ne 1) { throw 'Container cleanup was not attempted' }
    $global:SfRemoteContext=$true
    $before=$global:SfDockerCalls.Count
    $denied=$false
    try { & "$PSScriptRoot\Test-Foods-Recovery.ps1" -DumpPath $sfArchive } catch { $denied=$_.Exception.Message -like '*not a remote Docker host*' }
    if (-not $denied) { throw 'Remote Docker context was not rejected' }
    if ($global:SfDockerCalls.Count -ne $before+1) { throw 'Remote test proceeded beyond context inspection' }
    Write-Host 'PASS: Windows wrapper arguments, local-context restriction, read-only mounts, report and cleanup. Synthetic mock only.'
} finally {
    Remove-Item Function:\docker -ErrorAction SilentlyContinue
    $env:LOCALAPPDATA=$sfSavedLocalAppData
    Remove-Item -LiteralPath $sfTestRoot -Recurse -Force
}
