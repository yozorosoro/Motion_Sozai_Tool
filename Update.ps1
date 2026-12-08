$ErrorActionPreference = 'Stop'
$ProgressPreference = 'Continue'
$root = $PSScriptRoot
$feed = 'https://raw.githubusercontent.com/yozorosoro/Motion_Sozai_Tool/main/update.json'
$id = 'com.yosora.motionsozai'
$work = $null
$backup = $null
$changed = @()
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $installed = Get-Content -LiteralPath (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json
    if ($installed.id -ne $id) { throw 'Not a Motion Sozai Tool installation.' }
    $release = Invoke-RestMethod -Uri ($feed + '?t=' + [DateTime]::UtcNow.Ticks)
    if ($release.schema -ne 1 -or $release.version -notmatch '^\d{1,6}\.\d{1,6}\.\d{1,6}$') { throw 'Invalid update metadata.' }
    if ([version]$release.version -le [version]$installed.version) { Write-Host 'Already up to date.'; exit 0 }
    $expected = 'https://github.com/yozorosoro/Motion_Sozai_Tool/releases/download/v' + $release.version + '/Motion_Sozai_Tool_v' + $release.version + '.zip'
    if ($release.package -cne $expected -or $release.sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'No verified package has been published for this version.' }
    Write-Host ('Update: ' + $installed.version + ' -> ' + $release.version)
    Write-Host $release.notes
    if ((Read-Host 'Download and install? Type Y to confirm') -ne 'Y') { exit 0 }
    $work = Join-Path ([IO.Path]::GetTempPath()) ('MotionSozaiUpdate-' + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $work | Out-Null
    $zip = Join-Path $work 'update.zip'
    Invoke-WebRequest -UseBasicParsing -Uri $expected -OutFile $zip
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $release.sha256) { throw 'SHA-256 mismatch. No files changed.' }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($zip)
    try {
        $allowed = '^(?:src/[A-Za-z0-9_.-]+\.js|tests/[A-Za-z0-9_.-]+\.cjs|index\.html|style\.css|manifest\.json|README\.txt|DEVELOPMENT\.md|UPDATE\.md|PAKO_LICENSE\.txt|Update\.cmd|Update\.ps1)$'
        $stage = Join-Path $work 'stage'; New-Item -ItemType Directory -Path $stage | Out-Null
        $seen = @{}; $total = 0
        foreach ($entry in $archive.Entries) {
            $name = $entry.FullName.Replace('\','/')
            if ($name.StartsWith('Motion_Sozai_Tool/')) { $name = $name.Substring(18) }
            if ($name.EndsWith('/') -or $name -eq '') { continue }
            if ($name -notmatch $allowed -or $seen.ContainsKey($name)) { throw ('Unexpected package entry: ' + $name) }
            $seen[$name] = $true; $total += $entry.Length
            if ($total -gt 100MB) { throw 'Package exceeds size limit.' }
            $dest = Join-Path $stage $name; New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$dest,$false)
        }
    } finally { $archive.Dispose() }
    $next = Get-Content -LiteralPath (Join-Path $stage 'manifest.json') -Raw | ConvertFrom-Json
    if ($next.id -ne $id -or $next.version -ne $release.version -or -not $seen.ContainsKey('index.html') -or -not $seen.ContainsKey('src/main.js')) { throw 'Package identity/version mismatch.' }
    Write-Host 'Save your edits, close Premiere Pro and unload the plugin in UXP Developer Tool.'
    Read-Host 'Press Enter after closing Premiere' | Out-Null
    if (Get-Process -Name 'Adobe Premiere Pro','Adobe Premiere Pro (Beta)' -ErrorAction SilentlyContinue) { throw 'Premiere is still running. No files changed.' }
    $backup = Join-Path $env:LOCALAPPDATA ('MotionSozaiUpdater\Backups\' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $backup | Out-Null
    # Copy only package-owned files. Never remove library or settings folders.
    foreach ($name in $seen.Keys) {
        $target = Join-Path $root $name
        $saved = Join-Path $backup $name
        if (Test-Path -LiteralPath $target) {
            New-Item -ItemType Directory -Force -Path (Split-Path $saved) | Out-Null
            Copy-Item -LiteralPath $target -Destination $saved
        }
    }
    foreach ($name in @($seen.Keys | Where-Object { $_ -ne 'manifest.json' }) + @('manifest.json')) {
        $target = Join-Path $root $name
        New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null
        $changed += $name
        Copy-Item -LiteralPath (Join-Path $stage $name) -Destination $target -Force
    }
    Write-Host ('Update complete. Backup: ' + $backup)
    Write-Host 'Restart Premiere and load the plugin in UXP Developer Tool.'
} catch {
    Write-Host $_ -ForegroundColor Red
    foreach ($name in $changed) {
        try {
            $target = Join-Path $root $name; $saved = Join-Path $backup $name
            if (Test-Path -LiteralPath $saved) { Copy-Item -LiteralPath $saved -Destination $target -Force }
            elseif (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target }
        } catch { Write-Host ('Rollback failed: ' + $name) -ForegroundColor Red }
    }
    if ($backup) { Write-Host ('Backup: ' + $backup) }
    exit 1
} finally { if ($work -and (Test-Path -LiteralPath $work)) { Remove-Item -LiteralPath $work -Recurse -Force } }
