$ErrorActionPreference = "Stop"
$Root = "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"
$HtmlPath = Join-Path $Root "index.html"
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path -LiteralPath $HtmlPath)) {
    throw "Missing index.html at $HtmlPath"
}

$Html = [System.IO.File]::ReadAllText($HtmlPath, [System.Text.Encoding]::UTF8)
$OriginalHtml = $Html

$Html = [regex]::Replace(
    $Html,
    '(<section\b[^>]*id="clienthub-lead-panel"[^>]*class=")([^"]*)(")',
    {
        param($m)
        $cls = $m.Groups[2].Value
        if ($cls -notmatch 'max-w-3xl') {
            $cls = ("max-w-3xl mx-auto w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 sm:p-5 pb-20 sm:pb-6 " + $cls).Trim()
        }
        return $m.Groups[1].Value + $cls + $m.Groups[3].Value
    },
    1
)

$Html = [regex]::Replace(
    $Html,
    '(<div\b[^>]*role="tablist"[^>]*class=")([^"]*)(")',
    {
        param($m)
        $targetClass = "flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto"
        return $m.Groups[1].Value + $targetClass + $m.Groups[3].Value
    },
    1
)

$SummaryMarker = "<!-- clienthub-crm-summary-pills -->"
if (-not $Html.Contains($SummaryMarker)) {
    $SummaryBlock = $SummaryMarker + "`r`n" +
        '<div class="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">' + "`r`n" +
        '    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">Leads: <strong x-text="savedLeads.length">0</strong></span>' + "`r`n" +
        '    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Filtered: <strong x-text="filteredSavedLeads.length">0</strong></span>' + "`r`n" +
        '    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200">Queued: <strong x-text="outreachQueueState && outreachQueueState.items ? outreachQueueState.items.length : 0">0</strong></span>' + "`r`n" +
        '</div>'

    $TablistStart = $Html.IndexOf('role="tablist"')
    if ($TablistStart -ge 0) {
        $TabwhatsappIdx = $Html.IndexOf('id="tab-whatsapp"', $TablistStart)
        if ($TabwhatsappIdx -ge 0) {
            $CloseBtnIdx = $Html.IndexOf('</button>', $TabwhatsappIdx)
            if ($CloseBtnIdx -ge 0) {
                $CloseDivIdx = $Html.IndexOf('</div>', $CloseBtnIdx)
                if ($CloseDivIdx -ge 0) {
                    $InsertPos = $CloseDivIdx + 6
                    $Html = $Html.Substring(0, $InsertPos) + "`r`n" + $SummaryBlock + $Html.Substring($InsertPos)
                }
            }
        }
    }
}

$StickyMarker = "<!-- clienthub-sticky-action-bar -->"
if (-not $Html.Contains($StickyMarker)) {
    $StickyBar = $StickyMarker + "`r`n" +
        '<div class="sticky bottom-2 z-20 mt-4 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-md px-3 py-2 flex items-center justify-between gap-2">' + "`r`n" +
        '    <div class="flex items-center gap-1.5">' + "`r`n" +
        '        <button type="button" @click="setActiveTab(''capture'')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white min-h-[36px] cursor-pointer">Capture</button>' + "`r`n" +
        '        <button type="button" @click="setActiveTab(''crm'')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200 min-h-[36px] cursor-pointer">CRM</button>' + "`r`n" +
        '        <button type="button" @click="setActiveTab(''whatsapp'')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 min-h-[36px] cursor-pointer">WhatsApp</button>' + "`r`n" +
        '    </div>' + "`r`n" +
        '    <button type="button" @click="exportLeads(''csv'')" class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 min-h-[36px] cursor-pointer">Export CSV</button>' + "`r`n" +
        '</div>'

    $SectionCloseIdx = $Html.LastIndexOf("</section>")
    if ($SectionCloseIdx -ge 0) {
        $Html = $Html.Substring(0, $SectionCloseIdx) + $StickyBar + "`r`n" + $Html.Substring($SectionCloseIdx)
    }
}

if ($Html -ne $OriginalHtml) {
    [System.IO.File]::WriteAllText($HtmlPath, $Html, $Utf8NoBom)
    Write-Host "Updated $HtmlPath with mobile card shell, metric pills, and sticky bar." -ForegroundColor Green
} else {
    Write-Host "No changes needed in $HtmlPath." -ForegroundColor Yellow
}

Set-Location -LiteralPath $Root
npx playwright test --reporter=line