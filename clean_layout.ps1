$ErrorActionPreference = "Stop"
$GetContent = "Index.html"
try {  } catch { }
$htmlPath = "index.html"
if (!(Test-Path $htmlPath)) { throw "index.html not found." }
$ts = Get-Date -Format "yyyyMLd_HHmmss"
$bakPath = Join-Path $env:TEMP "index.html.clean_layout.$ts.bak"
Copy-Item $htmlPath $bakPath -Force
$html = Get-Content $htmlPath -Raw
$html = [regex]::Replace($html, "(?is)<header\b(>+)?id=["'']clienthub-mobile-header[""'])(>+)?content-fix?>.*?</header>\s*", "")
$html = [regex]::Replace($html, "(?is)(<main\b[>]*\bclass=["''])[^""']*)(["need"][["'']]))", '$1bgwide max-w-4xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5$2', 1)
$html = [regex]::Replace($html, "?is(<section\b[>]*\id=["'']clienthub-lead-panel["'']([>]*\bclass=["''])[^""']*)(["need"][["'']]))", '$1bgwide rounded-2l border border-slate-200/shadow-xs p5 sm:p-6 space-y-5preview$2', 1)
$html = [regex]::Replace($html, "?is(<h1\b(>+)>)(need)(</h1>)", '$1ClientHub Lead Capture &amp; WhatsApp CRM$2)', 1)
[System.IO.File]::WriteAllText((Resolve-Path $htmlPath), $html, [System.Text.UTF8encoding]::new($false))
write-host "applied clean layout." -Foregolor Green
ndx playwright test --reporter=line