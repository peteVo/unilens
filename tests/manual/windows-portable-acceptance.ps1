#Requires -Version 7.0
<#
Manual QA only: use a disposable, non-admin Windows x64 account/VM with a fresh
profile, no running UniLens, and no private data. Extract the Windows workflow
artifact into a private local folder. Obtain the actual full commit and portable
SHA-256 independently from verified run evidence, not from the folder being tested.

  ./tests/manual/windows-portable-acceptance.ps1 -DisposableTestHost -CandidateDirectory C:\qa\candidate -ExpectedCommit <40hex> -ExpectedSha256 <64hex>
Add -Observe to perform the timed, operator-supervised GUI portion. Nothing is
launched, installed, killed, deleted, uploaded, or added to a trust store here.
Observe the real portable wrapper; do not open its extracted child/NSIS installer.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$CandidateDirectory,
  [Parameter(Mandatory)][string]$ExpectedCommit,
  [Parameter(Mandatory)][string]$ExpectedSha256,
  [switch]$DisposableTestHost,
  [switch]$Observe
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Wait-Observation([char]$Expected, [int]$Seconds) {
  $timer = [Diagnostics.Stopwatch]::StartNew()
  while ($timer.Elapsed.TotalSeconds -lt $Seconds) {
    if ([Console]::KeyAvailable) {
      $key = [char]::ToUpperInvariant([Console]::ReadKey($true).KeyChar)
      if ($key -eq 'B') { return 'operator-blocked' }
      if ($key -eq $Expected) { return 'observed' }
    }
    Start-Sleep -Milliseconds 100
  }
  return 'timed-out'
}

$held = $null
$exitCode = 1
try {
  if (-not $IsWindows -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64' -or -not $DisposableTestHost) {
    throw 'host'
  }
  $who = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
  if ($who.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'elevation' }
  if ($ExpectedCommit -cnotmatch '^[0-9a-f]{40}$' -or $ExpectedSha256 -cnotmatch '^[0-9a-f]{64}$') { throw 'metadata' }
  if ($CandidateDirectory -notmatch '^[a-zA-Z]:[\\/]' -or $CandidateDirectory.Substring(2).Contains(':')) { throw 'path' }
  $dir = [IO.DirectoryInfo]::new([IO.Path]::GetFullPath($CandidateDirectory))
  if ([IO.DriveInfo]::new($dir.Root.FullName).DriveType -ne 'Fixed') { throw 'drive' }
  # Check from the root down; do not follow a junction out of the selected disk.
  $ancestors = [Collections.Generic.Stack[IO.DirectoryInfo]]::new()
  for ($d = $dir; $null -ne $d; $d = $d.Parent) { $ancestors.Push($d) }
  while ($ancestors.Count -gt 0) {
    $d = $ancestors.Pop()
    if (-not $d.Exists -or ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'directory' }
  }
  $manifest = [IO.FileInfo]::new([IO.Path]::Combine($dir.FullName, 'desktop-candidate-windows.json'))
  if (-not $manifest.Exists -or ($manifest.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $manifest.Length -lt 1 -or $manifest.Length -gt 65536) { throw 'manifest' }
  $meta = [IO.File]::ReadAllText($manifest.FullName) | ConvertFrom-Json
  if ($meta.application -cne 'org.unilens.desktop' -or $meta.commit -cne $ExpectedCommit -or
      $meta.version -cnotmatch '^(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})$') { throw 'revision' }
  $assets = @($meta.artifacts | Where-Object { $_.target -ceq 'windows-portable-x64' })
  $name = "UniLens-$($meta.version)-windows-x64-portable.exe"
  if ($assets.Count -ne 1 -or $assets[0].filename -cne $name -or $assets[0].sha256 -cne $ExpectedSha256) { throw 'target' }
  $file = [IO.FileInfo]::new([IO.Path]::Combine($dir.FullName, $name))
  if (-not $file.Exists -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'file' }
  # Keep the verified file open without share-write/delete during observation.
  $held = [IO.File]::Open($file.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
  if ($held.Length -lt 50MB -or $held.Length -gt 1GB -or ($assets[0].bytes -isnot [long] -and $assets[0].bytes -isnot [int])) { throw 'size' }
  if ($held.Length -ne $assets[0].bytes -or $held.ReadByte() -ne 0x4D -or $held.ReadByte() -ne 0x5A) { throw 'wrapper' }
  $held.Position = 0
  $hash = [Security.Cryptography.SHA256]::Create()
  try { $actual = [BitConverter]::ToString($hash.ComputeHash($held)).Replace('-', '').ToLowerInvariant() } finally { $hash.Dispose() }
  if ($actual -cne $ExpectedSha256) { throw 'digest' }

  $status = 'preflight-only'
  if ($Observe) {
    if ([Console]::IsInputRedirected -or -not [Environment]::UserInteractive) { throw 'interactive' }
    Write-Host "Open $name in the exact selected folder normally, without changing OS protections."
    Write-Host 'Press R only after observing Set up UniLens, choosing English in its language selector, and seeing Today. B = blocked/warning. Limit: 90 seconds.'
    $status = Wait-Observation 'R' 90
    if ($status -eq 'observed') {
      Write-Host 'Close only the observed UniLens window. Press C when it has closed, or B if blocked. Limit: 15 seconds.'
      $status = Wait-Observation 'C' 15
      if ($status -eq 'observed') { $status = 'operator-observed-ready-and-window-closed' }
    }
    Write-Host 'If the window remains, close only that window. Dispose of the disposable test environment yourself.'
  }
  [ordered]@{ status = $status; commit = $ExpectedCommit; target = 'windows-portable-x64'; sha256 = $actual
    guiEvidence = 'operator observation only when reported'; wrapperExitCode = $null
    processCleanupVerified = $false; runtimeSandboxAttested = $false } | ConvertTo-Json -Compress
  $exitCode = if ($status -in @('preflight-only', 'operator-observed-ready-and-window-closed')) { 0 } else { 2 }
} catch {
  [Console]::Error.WriteLine('Portable acceptance not verified: host, preflight or observation requirements were not met.')
} finally {
  if ($null -ne $held) { $held.Dispose() }
}
exit $exitCode
