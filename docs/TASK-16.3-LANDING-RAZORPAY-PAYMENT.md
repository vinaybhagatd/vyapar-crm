# TASK 16.3 - Landing page Razorpay Pro payment

**Status:** Complete - implemented and verified (2026-12-19)
**Depends on:** Landing page (`landing.html`), GitHub Pages deployment
**Scope:** Add a one-time ClientHub Pro pricing section and Razorpay hosted Payment Link checkout to the static landing page. No backend, no API keys, no secret values in client code.

---

## 1. Audit findings

| # | Finding | Evidence |
| :-- | :--- | :--- |
| P1 | The landing page has no pricing or payment path. | `landing.html` ends after the features grid and a free-launch footer CTA; there is no plan, price, or checkout. |
| P1 | The site is static (GitHub Pages / Netlify), so a server-side Razorpay order flow is unavailable. | `landing.html` is a standalone HTML file deployed to GitHub Pages; no backend functions exist for this page. |
| Security | Razorpay Key Secret must never ship to the browser. | A static page can safely use a Razorpay Payment Link or Payment Button; it must not contain `key_secret` or create orders client-side. |

## 2. Design decisions

### 2.1 Hosted Razorpay Payment Link

- Use a Razorpay **Payment Link** (hosted checkout), which supports UPI, cards, netbanking and wallets without exposing API secrets.
- The landing page contains a single configuration block at the bottom:
  - `gateway: 'razorpay'`
  - `planName: 'ClientHub Pro'`
  - `priceInr: 999` (placeholder one-time price)
  - `paymentLink: ''` (replace with the real `https://rzp.io/l/...` Payment Link)
- The script renders the configured price into the pricing card and pay button, then:
  - configures the pay button as a normal HTTPS link when a Payment Link is present;
  - otherwise keeps the visitor on the page and reveals an accessible status message explaining that the Payment Link is not configured yet.
- Only `https:` URLs are accepted from the configuration. No query-string or user-supplied link is injected into the page.
- A small `window.ClientHubPayment` object exposes the resolved gateway, plan, price, link and `isConfigured` state for diagnostics/tests.

### 2.2 UI

- New `#pricing` section between Features and the footer with:
  - one-time Pro plan card and `₹999` placeholder price;
  - included ClientHub capabilities;
  - `#razorpay-pay-btn` with Razorpay payment label;
  - `#razorpay-payment-note` trust line and `#razorpay-payment-status` live region.
- Header gains a desktop-only Pricing link; the hero and footer link to the pricing section without adding mobile header overflow.
- Existing launch CTAs, podcast player, features and dark visual language remain unchanged.

## 3. Scope review

### In scope

1. `landing.html`: pricing section, Razorpay Payment Link config, pay button behavior, status message, header/hero/footer links.
2. New Playwright spec for the static config, placeholder behavior, configured checkout navigation and secret hygiene.
3. Task/project documentation.

### Out of scope

- Server-side order creation, webhooks, receipts, refunds, license activation, or app-side Pro feature gating.
- Storing Razorpay Key ID / Key Secret in the repository.
- Changing the ClientHub PWA, service worker, offline cache, or existing app tests.

## 4. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | Landing page shows a one-time ClientHub Pro plan at the configured placeholder price with a Razorpay pay button and secure-checkout note. | Pass |
| AC2 | With an empty Payment Link, clicking the button does not navigate and reveals an accessible `role="status"` setup message. | Pass |
| AC3 | With a configured HTTPS Payment Link, the button points to it and navigates to the hosted Razorpay checkout. | Pass |
| AC4 | No Razorpay Key Secret, API key or secret value ships in `landing.html`; existing landing sections and app links remain intact. | Pass |
| AC5 | New landing spec (3 tests) and the full local Playwright gate pass (**161 passed / 0 failed**). | Pass |

## 5. Verification

- `node --check tests/phase16.task16.3.landing-razorpay-payment.spec.js`
- Targeted: `npx playwright test tests/phase16.task16.3.landing-razorpay-payment.spec.js --reporter=line`
- Full gate: `npx playwright test tests/ --reporter=line`

## 6. Go-live follow-up

Replace the placeholder values in `landing.html` before accepting real payments:

1. Set `paymentLink` to the Razorpay Payment Link URL.
2. Set `priceInr` to the final one-time price and update the static fallback text (`₹999`) in the pricing card, hero note and footer CTA.
3. Configure the Payment Link success/redirect URL in the Razorpay dashboard to return customers to the landing page or app.
