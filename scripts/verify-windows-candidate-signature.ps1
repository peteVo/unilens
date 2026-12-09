# Verification only. Inputs must come from independently approved records, NOT the file being verified.
# Uses the host's Authenticode trust policy; does not sign, execute, enable updates or test SmartScreen.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$LiteralPath,
  [Parameter(Mandatory)][ValidatePattern('^[0-9A-Fa-f]{64}$')][string]$ExpectedFileSha256,
  [Parameter(Mandatory)][ValidatePattern('^[0-9A-Fa-f]{64}$')][string]$ExpectedSignerCertSha256
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Signature verification requires Windows PowerShell 7 or later on Windows.' }
$item = Get-Item -LiteralPath $LiteralPath -Force
if ($item -isnot [System.IO.FileInfo] -or $item.Extension -ine '.exe' -or
    ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
  throw 'Expected an ordinary .exe file.'
}
# Do not allow writes or deletion while checking identity and verifying the signature.
$handle = [System.IO.File]::Open($item.FullName, 'Open', 'Read', 'Read')
try {
  $digest = [Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($handle))
  if ($digest -ine $ExpectedFileSha256) { throw 'Candidate file SHA-256 mismatch.' }
  $signature = Microsoft.PowerShell.Security\Get-AuthenticodeSignature -LiteralPath $item.FullName
  if ($signature.Status -ne [System.Management.Automation.SignatureStatus]::Valid) {
    throw "No valid Windows signature (status: $($signature.Status))."
  }
  # PowerShell can prefer a catalog signature even when an embedded one exists. Fail closed.
  if ($signature.SignatureType.ToString() -cne 'Authenticode' -or $null -eq $signature.SignerCertificate) {
    throw 'Expected an embedded Authenticode signer certificate.'
  }
  $signer = [Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($signature.SignerCertificate.RawData))
  if ($signer -ine $ExpectedSignerCertSha256) { throw 'Signer certificate SHA-256 mismatch.' }
  if ($null -eq $signature.TimeStamperCertificate) { throw 'No timestamp certificate reported by Windows.' }
  # A timestamp certificate was observed; not an independent timestamp, revocation or SmartScreen review.
  [pscustomobject]@{
    schema = 1; verification = 'embedded-authenticode'; hostTrustStatus = 'Valid'
    fileSha256 = $digest.ToLowerInvariant(); signerCertificateSha256 = $signer.ToLowerInvariant()
    timestampCertificatePresent = $true
  } | ConvertTo-Json -Compress
} finally {
  $handle.Dispose()
}
