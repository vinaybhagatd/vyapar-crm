# PHASE 07 — WHATSAPP OUTREACH

**Status:** Delivered.
**Reconstruction note:** this file was a 0-byte placeholder named `PHASE-07-LEAD-MANAGEMENT.md`. It
was renamed and written on 2026-12-02 from `crm-whatsapp-*.js`, `index.html` and
`tests/phase7.task7.1`. Lead management itself lives in Phase 6 (Local CRM); Phase 7 is outreach.

---

## Deliverables (as built)

### Link and message builder (`crm-whatsapp-link.js`)

- `normalizeWhatsAppPhone` strips formatting and keeps digits (country code expected).
- `formatWhatsAppOutreachMessage` substitutes `{{Name}}`, `{{Business}}`, `{{Phone}}`, `{{Email}}`,
  `{{City}}`, `{{Niche}}`, `{{Status}}`, `{{FollowUpDate}}` into the template, collapses runs of
  whitespace and truncates to the platform text limit.
- `buildWhatsAppChatUrl` returns `https://wa.me/<digits>?text=<encoded>` (or `null` when the phone
  has no usable digits), optionally without the text parameter.

### Outreach queue (`crm-whatsapp-queue.js`)

- `matchesCriteria` filters leads by status / niche / search text.
- `buildOutreachQueueItems` produces ordered queue entries with message text and URL.
- `batchOpenOutreachQueue` opens chats one at a time with a popup-blocked fallback that surfaces the
  URL instead of failing silently.

### UI (`index.html`)

- Template presets plus a token template editor with a live preview.
- Queue filters, per-lead and batch "open WhatsApp" actions, and a session progress counter
  (`n of m sent this session`, held in page state only).
- Backup reminder banner: shown when saved leads exist and the last export is **more than 24 hours**
  old (or no export was ever recorded); dismissed for the session by the dismiss button, and cleared
  by any export. Only `clienthub_last_backup_at` is persisted (`localStorage`).

## Artifacts

| File | Role |
| :--- | :--- |
| `crm-whatsapp-link.js` | Phone normalization, template tokens, `wa.me` URLs |
| `crm-whatsapp-queue.js` | Filtering, queue construction, batched opening |
| `index.html` | Presets, preview, queue controls, progress, backup banner |

## Verification

```bash
npx playwright test tests/phase7.task7.1.whatsapp-ui-outreach.spec.js
npx playwright test tests/phase6.task6.7.crm-whatsapp-link-queue.spec.js
```

Covers preset/token preview updates, queue filtering, single and batch open (popup intercepted),
backup reminder display/clear, and the progress counter.

## Known deviations

- There is no automated sending. Every action opens `wa.me` in a new tab/window; the user presses
  send in WhatsApp. This is intentional (no backend, no automation of a third-party account).
- Progress state is per page session and is not persisted.
