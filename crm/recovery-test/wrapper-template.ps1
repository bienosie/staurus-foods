# Staurus Foods local recovery rehearsal. Windows PowerShell 5.1 compatible.
# Reads the selected decrypted archive; never uploads it or asks for a password/key.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$DumpPath)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$sfImage = 'supabase/postgres@sha256:f371b5f3f2ac0a05703f33d6e6134515fb2498cab708fb948a0aeb7481467c00'
$sfContainer = 'foods-recovery-test-' + [Guid]::NewGuid().ToString('N')
$sfKit = Join-Path ([IO.Path]::GetTempPath()) $sfContainer
$sfFiles = @'
__EMBEDDED_FILES__
'@ | ConvertFrom-Json
function Invoke-FoodsDocker {
    param([string[]]$DockerArguments)
    $ErrorActionPreference = 'Continue'
    $sfOutput = @(& docker --context desktop-linux @DockerArguments 2>&1)
    $sfCode = $LASTEXITCODE
    return @{ Code=$sfCode; Lines=$sfOutput }
}
if ($env:OS -ne 'Windows_NT') { throw 'Use Windows PowerShell on your own Windows PC.' }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop is required.' }
$sfFile = Get-Item -LiteralPath $DumpPath
if ($sfFile.PSIsContainer -or $sfFile.Length -lt 5 -or $sfFile.Length -gt 104857600) { throw 'Choose the decrypted custom-format .dump file (up to 100 MiB).' }
if ($sfFile.FullName.Contains(',')) { throw 'Use a file path without a comma for this Docker mount.' }
$sfStream = [IO.File]::OpenRead($sfFile.FullName)
try { $sfHeader=New-Object byte[] 5; [void]$sfStream.Read($sfHeader,0,5) } finally { $sfStream.Dispose() }
if ([Text.Encoding]::ASCII.GetString($sfHeader) -ne 'PGDMP') { throw 'This is not a decrypted PostgreSQL custom-format archive. Decrypt it in Kleopatra first.' }
$sfContext=Invoke-FoodsDocker -DockerArguments @('context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}')
if ($sfContext.Code -ne 0 -or (($sfContext.Lines -join '').Trim()) -notmatch '^npipe:') { throw 'The desktop-linux context must point to local Docker Desktop, not a remote Docker host.' }
$sfInfo=Invoke-FoodsDocker -DockerArguments @('info','--format','{{.OSType}}')
if ($sfInfo.Code -ne 0 -or (($sfInfo.Lines -join '').Trim()) -ne 'linux') { throw 'Start Docker Desktop with its Linux engine.' }
Write-Host 'Downloading the fixed Supabase PostgreSQL test image. The backup is not mounted during download.'
$sfPull=Invoke-FoodsDocker -DockerArguments @('pull',$sfImage)
if ($sfPull.Code -ne 0) { throw 'Image download failed. No restore was started.' }
[void][IO.Directory]::CreateDirectory($sfKit)
try {
    foreach ($sfAsset in $sfFiles.PSObject.Properties) {
        [IO.File]::WriteAllBytes((Join-Path $sfKit $sfAsset.Name),[Convert]::FromBase64String($sfAsset.Value))
    }
    Write-Host 'Restoring in a temporary container with no network or published ports. Your original archive is read-only.'
    $sfArgs=@('run','--rm','--name',$sfContainer,'--network','none','--read-only','--user','postgres',
      '--cap-drop','ALL','--security-opt','no-new-privileges','--no-healthcheck','--memory','1g','--cpus','2','--pids-limit','128',
      '--tmpfs','/rehearsal:rw,nosuid,nodev,noexec,size=512m,mode=1777',
      '--mount',('type=bind,source='+$sfKit+',target=/kit,readonly'),
      '--mount',('type=bind,source='+$sfFile.FullName+',target=/backup.dump,readonly'),
      '-e','FOODS_ISOLATED_RESTORE=yes','--entrypoint','bash',$sfImage,'/kit/run.sh')
    $sfRun=Invoke-FoodsDocker -DockerArguments $sfArgs
    $sfText=$sfRun.Lines -join "`n"
    if ($sfRun.Code -ne 0) {
        $sfStage=[regex]::Match($sfText,'RECOVERY_CHECK_FAILED stage=[a-z_]+').Value
        if (-not $sfStage) { $sfStage='Container could not complete the restore.' }
        throw ($sfStage+' No success is claimed. The original archive has not been changed.')
    }
    $sfMatch=[regex]::Match($sfText,'(?s)FOODS_LOCAL_RESTORE_REPORT_BEGIN\s*(\{.*?\})\s*FOODS_LOCAL_RESTORE_REPORT_END')
    if (-not $sfMatch.Success) { throw 'No complete restore report was returned.' }
    $sfReport=$sfMatch.Groups[1].Value | ConvertFrom-Json
    if (-not $sfReport.archive_restore_completed -or -not $sfReport.test_rows_rolled_back) { throw 'Restore verification did not pass.' }
    $sfReport | Add-Member -NotePropertyName tested_at_utc -NotePropertyValue ([DateTime]::UtcNow.ToString('o'))
    $sfReport | Add-Member -NotePropertyName archive_sha256 -NotePropertyValue ((Get-FileHash -LiteralPath $sfFile.FullName -Algorithm SHA256).Hash.ToLowerInvariant())
    $sfReport | Add-Member -NotePropertyName image -NotePropertyValue $sfImage
    $sfReports=Join-Path $env:LOCALAPPDATA 'StaurusFoods\RecoveryReports'
    [void][IO.Directory]::CreateDirectory($sfReports)
    $sfReportPath=Join-Path $sfReports ($sfContainer+'.json')
    [IO.File]::WriteAllText($sfReportPath,($sfReport | ConvertTo-Json -Depth 8),(New-Object Text.UTF8Encoding($false)))
    Write-Host 'PASS: complete archive restore and local SQL permission checks. Temporary test changes rolled back.'
    Write-Host ('Private aggregate report: '+$sfReportPath)
    Write-Host 'This does not verify a replacement Supabase service, global roles/passwords, source comparison or Storage files.'
} finally {
    $sfRemoval=Invoke-FoodsDocker -DockerArguments @('rm','-f',$sfContainer)
    if (Test-Path -LiteralPath $sfKit -PathType Container) { Remove-Item -LiteralPath $sfKit -Recurse -Force }
}
