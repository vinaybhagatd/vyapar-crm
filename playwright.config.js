// Legacy UI specs that pin the pre-v2 ClientHub shell (removed workspace tabs,
// #clienthub-lead-panel, #ch-card-scanner, old 5-tab navigation, v38 cache name).
// Those UI contracts were intentionally replaced by the mobile-first v2 redesign;
// equivalent coverage now lives in tests/v2-redesign.spec.js and
// tests/ui-overlap-detection.spec.js. Pure module/worker/storage specs and
// deployment checks remain active in the default run.
const SUPERSEDED_LEGACY_UI_SPECS = [
    '**/google-reviews.spec.js',
    '**/mr-1.3.workspace-tablist-keyboard.spec.js',
    '**/phase10.task10.1.ocr-model-wiring.spec.js',
    '**/phase10.task10.8.workspace-tabs.spec.js',
    '**/phase10.task10.9.ocr-init-budgets.spec.js',
    '**/phase10.voice-pause-and-reset.spec.js',
    '**/phase12.task12.2.capture-tokens.spec.js',
    '**/phase12.task12.4.tailwind-build.spec.js',
    '**/phase12.task12.5.bottom-nav.spec.js',
    '**/phase12.task12.6.outreach-progress.spec.js',
    '**/phase14.task14.1.hubspot-scanner.spec.js',
    '**/phase14.task14.2.hubspot-scanner-refinement.spec.js',
    '**/phase14.task14.3.mobile-responsiveness.spec.js',
    '**/phase15.task15.1.capture-hierarchy.spec.js',
    '**/phase15.task15.2.crm-whatsapp-alignment.spec.js',
    '**/phase15.task15.3.lead-review-hierarchy.spec.js',
    '**/phase15.task15.4.google-review-id-collisions.spec.js',
    '**/phase16.task16.1.whatsapp-outreach-presets.spec.js',
    '**/phase16.task16.2.voice-outreach-context-bridge.spec.js',
    '**/phase5.mvp.ocr-autofill-smoke.spec.js',
    '**/phase6.task6.3b.crm-dedup-ui-wiring.spec.js',
    '**/phase6.task6.4.crm-ui-wiring.spec.js',
    '**/phase7.task7.1.whatsapp-ui-outreach.spec.js',
    '**/phase7.task7.5.1.header-modernization.spec.js',
    '**/phase8.voice-capture.spec.js'
];

// This spec runs against the deployed production URL and needs a valid Netlify
// access-control session (.netlify-auth-state.json + network). It is kept for
// explicit post-deploy checks (`npx playwright test verify-authenticated-pwa.spec.js`)
// but excluded from the default local, offline-capable test run.
const EXTERNAL_ENVIRONMENT_SPECS = [
    '**/verify-authenticated-pwa.spec.js'
];

module.exports = {
    testIgnore: [...SUPERSEDED_LEGACY_UI_SPECS, ...EXTERNAL_ENVIRONMENT_SPECS],
    webServer: {
        command: 'npx serve .',
        port: 3000,
        reuseExistingServer: true
    }
};
