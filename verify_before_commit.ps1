$VerifyLocalPath = "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\verify_before_commit.ps1"

$VerifyLocalContent = @'
$ErrorActionPreference = "Stop"
$Root = "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"
Set-Location -LiteralPath $Root

Write-Host "=== 1. Git Status & Diff Summary ===" -ForegroundColor Cyan
git status -s
git diff --stat

Write-Host "`n=== 2. Full Playwright Test Run ===" -ForegroundColor Cyan
npx playwright test --reporter=line
'@

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($VerifyLocalPath, $VerifyLocalContent, $Utf8NoBom)
& $VerifyLocalPath