# Self-test only. Never derives an approved UniLens signer or authorizes a release.
# All executable fixtures are read as data; this test never starts them or changes trust stores.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'A Windows runner is required.' }
$verify = Join-Path $PSScriptRoot '../../scripts/verify-windows-candidate-signature.ps1'
function Assert-Rejected([scriptblock]$Run, [string]$ExpectedMessage) {
  try { $null = & $Run } catch {
    if ($_.Exception.Message -like $ExpectedMessage) { return }
    throw "Wrong rejection: $($_.Exception.Message)"
  }
  throw 'Verifier unexpectedly accepted a negative fixture.'
}
$root = [System.IO.Directory]::CreateTempSubdirectory('unilens-signature-').FullName
try {
  $wrong = '0' * 64
  # Use the runner's already installed PowerShell 7 executable as an independent vendor fixture.
  # SHA and pin derived here exercise matching only; they are not production policy inputs.
  $vendor = Join-Path $PSHOME 'pwsh.exe'
  $known = Get-AuthenticodeSignature -LiteralPath $vendor
  if ($known.Status.ToString() -cne 'Valid' -or $known.SignatureType.ToString() -cne 'Authenticode' -or
      !$known.SignerCertificate -or !$known.TimeStamperCertificate) { throw 'Signed vendor test fixture unavailable.' }
  $vendorHash = (Get-FileHash -LiteralPath $vendor -Algorithm SHA256).Hash
  $vendorPin = [Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($known.SignerCertificate.RawData))
  $valid = (& $verify $vendor $vendorHash $vendorPin) | ConvertFrom-Json
  if ($valid.verification -cne 'embedded-authenticode' -or $valid.fileSha256 -ine $vendorHash -or
      $valid.signerCertificateSha256 -ine $vendorPin -or !$valid.timestampCertificatePresent) {
    throw 'Incorrect positive result.'
  }
  Assert-Rejected { & $verify $vendor $wrong $vendorPin } 'Candidate file SHA-256 mismatch.'
  Assert-Rejected { & $verify $vendor $vendorHash $wrong } 'Signer certificate SHA-256 mismatch.'
  # Produce an unsigned PE assembly without generating signing keys or running the fixture.
  $unsigned = Join-Path $root 'unsigned.exe'
  $compiler = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
  $source = Join-Path $root 'Fixture.cs'
  Set-Content -LiteralPath $source -Value 'class Fixture { static void Main() {} }'
  & $compiler /nologo /target:exe "/out:$unsigned" $source
  if ($LASTEXITCODE -ne 0) { throw 'Unable to build unsigned PE fixture.' }
  $unsignedHash = (Get-FileHash -LiteralPath $unsigned -Algorithm SHA256).Hash
  Assert-Rejected { & $verify $unsigned $unsignedHash $vendorPin } 'No valid Windows signature (status: NotSigned).'
  Assert-Rejected { & $verify $source $unsignedHash $vendorPin } 'Expected an ordinary .exe file.'
  Write-Output 'Passed: existing signed vendor fixture; rejected wrong file, wrong signer, unsigned PE, non-EXE.'
} finally {
  Remove-Item -LiteralPath $root -Recurse -Force
}
