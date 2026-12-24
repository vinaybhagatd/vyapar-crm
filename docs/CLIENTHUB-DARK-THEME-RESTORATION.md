ClientHub Dark Navy + Indigo Theme Restoration Specification

Document: CLIENTHUB-DARK-THEME-RESTORATION.md

Recommended location:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\docs\CLIENTHUB-DARK-THEME-RESTORATION.md

Status: Implemented
Implementation status: Completed — DR-1, DR-2, MR-1.4 gate repair, and Playwright test alignment
Last updated: 2026-12-24
Priority: UI enhancement
Primary agent: Frontend Developer
Supporting agents: Code Reviewer, QA Engineer
Implementation commits: 4ac1c91 (DR-2), d464131 (MR-1.4), 1ebf84f (test alignment)

1. Purpose

Restore ClientHub's original professional dark-blue-and-indigo appearance while preserving its current architecture, workflows, features, and responsive behavior.

The restored interface must feel like a modern mobile CRM designed for:

Solo founders
Consultants
Freelancers
Insurance advisors
Real estate professionals
Field sales representatives
Small-business owners
Primary objective

Restore the visual identity, not the historical implementation.

The system must not revert to an older application version.

2. Historical Design Reference
Primary reference
Git commit: 2d4607f
File: index.html
Supporting references
9425020
e41a04a

These commits contain the historical dark visual foundation.

The source includes:

<body class="h-full bg-slate-900 text-slate-100 font-sans antialiased selection:bg-brand-500 selection:text-white">

The historical brand configuration includes:

brand: {
    50: '#eef2ff',
    100: '#e0e7ff',
    500: '#6366f1',
    600: '#4f46e5',
    700: '#4338ca',
    900: '#312e81'
}
Implementation rule

Historical files may be inspected using Git.

They must not be restored wholesale or copied over current application files.

3. Visual Design Principles

The restored interface must follow five principles.

3.1 Professional

Use restrained colors, consistent spacing, and clearly differentiated actions.

Avoid excessive gradients, rounded elements, and decorative effects.

3.2 Mobile-first

Prioritize the experience on phones with viewport widths of 320px to 430px.

3.3 Accessible

Maintain readable typography, sufficient color contrast, visible focus indicators, and comfortable touch targets.

3.4 Consistent

Use shared design tokens rather than introducing conflicting styles.

3.5 Offline-first

Do not introduce externally hosted fonts, CSS frameworks, icons, or other design dependencies.

4. Color System
4.1 Primary Palette
Role	Color	Hex
Main background	Dark Navy	#0F172A
Cards	Slate 800	#1E293B
Elevated surfaces	Slate 700	#334155
Primary accent	Indigo 500	#6366F1
Primary button	Indigo 600	#4F46E5
Dark accent	Indigo 900	#312E81
Main text	Slate 100	#F1F5F9
Secondary text	Slate 300	#CBD5E1
Borders	Slate 600	#475569
WhatsApp action	Green 600	#16A34A

These colors form the restored palette. Their use in foreground/background combinations is verified by Playwright contrast assertions in the Phase 14.2 and Phase 15.2 specs.

4.2 Semantic Color Roles

The dark theme must distinguish:

Primary actions
Secondary actions
Successful operations
Warnings
Errors
Disabled controls
Selected states
Focus states

Color must not be the only indication of application status.

5. Typography Specification
5.1 Font Family

Use a system font stack.

font-family:
    "Segoe UI",
    system-ui,
    -apple-system,
    BlinkMacSystemFont,
    sans-serif;

No additional font installation is required.

5.2 Typography Scale
Component	Mobile	Desktop
Application name	20px	24px
Page heading	24px	30px
Section heading	18px	20px
Body text	16px	16px
Form labels	14px	14px
Buttons	16px	16px
Supporting information	14px	14px
Mandatory preservation rule

The existing heading rhythm established in:

src/styles/tokens.css

must be preserved unless testing demonstrates a specific problem.

Do not reimplement heading spacing independently.

6. Responsive Layout Requirements
6.1 Mobile: Below 640px

The interface must:

Use a single-column layout.
Prioritize business-card scanning.
Preserve the existing mobile navigation.
Display readable lead information.
Prevent horizontal scrolling.
Maintain minimum 44px targets for primary interactive controls.
Keep WhatsApp actions accessible.
Preserve the existing viewport and zoom behavior.
Mobile card spacing

Recommended:

Horizontal padding: 16px
Card padding: 16px
Card gap: 12px
Card radius: 12px
6.2 Tablet: 640px to 1023px

The interface may use additional columns when supported by the existing component structure.

Avoid forcing desktop-style tables into narrow tablet layouts.

6.3 Desktop: 1024px and Above

Preserve the current desktop workspace.

Do not introduce a new sidebar or redesign the navigation.

Only update visual styling consistent with the restored theme.

7. Component-Level Requirements
7.1 Application Header

Target appearance:

Dark navy background
Light application title
Indigo accent
Clearly visible navigation controls

Preserve existing navigation behavior and accessibility attributes.

7.2 Business Card Scanner

Restyle:

Scanner container
Upload buttons
Camera controls
Recognition progress indicators
Validation messages

Do not modify OCR processing, image transformations, or extraction logic.

7.3 CRM Lead Cards

Use:

Dark slate surfaces
Light primary text
Subtle borders
Clear action-button hierarchy

Preserve:

Lead creation
Editing
Deletion
Filtering
Sorting
Import/export
IndexedDB persistence
7.4 WhatsApp Outreach

Use Indigo for general actions and the existing green semantic treatment for WhatsApp-specific actions.

Preserve:

Preset selection
Message templates
Follow-up stages
Custom presets
Outcome tracking
Reply-readiness indicators
Mobile touch targets

Do not change the underlying WhatsApp message logic.

7.5 Google Reviews

Apply the same dark card styling while preserving review-request functionality.

8. CSS Architecture
Primary Implementation File
C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\src\styles\tokens.css
Secondary Inspection File
C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\index.html
CSS implementation policy
Preserve existing token names.
Identify current color assignments before changing them.
Prefer updating semantic color values rather than adding duplicate selectors.
Preserve existing spacing and accessibility rules.
Avoid broad global overrides that affect unrelated components.
Do not introduce a new CSS framework.
Do not overwrite the current Tailwind stylesheet.
Do not remove component-specific styles without evidence that they are redundant.
Implemented design-token values

The restored palette is applied through the existing token names in `src/styles/tokens.css`. Key values include:

:root {
    --ch-canvas: #0f172a;
    --ch-surface: #1e293b;
    --ch-surface-sunken: #0f172a;

    --ch-ink: #f1f5f9;
    --ch-ink-2: #cbd5e1;

    --ch-accent: #6366f1;
    --ch-accent-ink: #a5b4fc;

    --ch-hairline-soft: #475569;
}

Additional semantic state tokens (success, warning, danger, and info) and measured contrast annotations are defined in the same file.

Important: Not every historical light-theme token can be safely inverted.

Text, button, status, and surface tokens were evaluated in context before final values were assigned.

9. Implementation Scope
Authorized Initial Task

Task DR-1: Restore the dark visual foundation

Scope:

src/styles/tokens.css

Responsibilities:

Inspect existing design tokens.
Identify background and surface color dependencies.
Apply dark navy and slate surface colors.
Apply corresponding readable text colors.
Preserve existing component spacing.
Preserve existing responsive rules.
Validate the affected screens.
Out of Scope
Rewriting index.html
Changing JavaScript
Changing Alpine.js
Modifying IndexedDB
Changing WhatsApp presets
Modifying OCR
Creating new features
Replacing Tailwind
Editing Playwright tests
Implementing future restoration tasks

Any required change outside the authorized stylesheet must be reported separately.

9.1 Completed Implementation Record

Task DR-1: Restore the dark visual foundation
- Applied dark navy canvas, dark slate surfaces, light text, indigo accents, semantic status tokens, and existing spacing/touch rules in `src/styles/tokens.css`.
- Preserved existing token names and responsive rules.

Task DR-2: Indigo button restoration and WhatsApp markup repair (`4ac1c91`)
- Updated `src/styles/tokens.css` and `index.html` for the indigo primary action treatment and Task 16.4 WhatsApp panel markup.

MR-1.4: Full-gate Playwright failure triage (`d464131`)
- Restored WhatsApp outreach markup and Alpine methods, normalized touch stages, removed the broken Email scanner action, repaired Task 16.4 tests, added `.ch-wa-template`, and bumped the service-worker cache to `clienthub-v38-cache`.

Test alignment (`1ebf84f`)
- Updated Phase 12.2, 12.6, 14.1, 14.2, and 15.2 Playwright expectations to the restored dark palette and measured contrast values.
- No production behavior changes were introduced by the test-alignment commit.

10. Acceptance Criteria

The initial task is complete only when the following conditions are verified.

ID	Acceptance criterion
DR-01	Main application background uses dark navy
DR-02	Cards use the approved dark slate surface palette
DR-03	Primary text remains readable
DR-04	Accent colors follow the restored indigo palette
DR-05	Existing 44px touch-target rules remain intact
DR-06	No horizontal overflow at 320px or 390px
DR-07	No broken navigation or hidden controls
DR-08	Scanner remains operational
DR-09	CRM lead management remains operational
DR-10	WhatsApp functionality remains operational
DR-11	Google Reviews remains operational
DR-12	No unrelated source files are modified
DR-13	Relevant Playwright tests pass
DR-14	Git scope review confirms authorized changes only

Color contrast must be measured rather than judged visually.

Verification status: Satisfied.

- Local Playwright gate over `tests/`: `171 passed / 0 failed` (MR-1.4 full-gate log).
- UI overlap gate: `4 passed`.
- Palette and contrast assertions: Phase 12.2, 12.6, 14.1, 14.2, and 15.2 specs pass after test alignment `1ebf84f`.
- Responsive, overflow, and touch-target coverage: Phase 14.3, Phase 15.2, and UI overlap specs pass.
- Syntax validation: `node --check` passed for changed JavaScript and Playwright spec files.
- The root-level `verify-authenticated-pwa.spec.js` production smoke test requires authenticated network access and is not part of the local `tests/` gate.

11. Testing Strategy

The Frontend Developer must verify:

Viewport widths
320px
375px
390px
640px
768px
1024px
1440px
Visual checks
Background and card contrast
Heading readability
Form-label readability
Input boundaries
Selected navigation states
Disabled controls
Focus indicators
Mobile overflow
Touch-target sizes
Functional checks
Business-card scanning
CRM lead creation and editing
WhatsApp message preparation
Custom preset persistence
Google Reviews
Offline behavior

Use the existing Playwright test suite.

Do not create new test files unless the task specification explicitly authorizes them.

12. Golden Workflow

Every implementation task must follow:

Design Spec
Build Prompt
Scope Review
Implementation
Acceptance Tests
Playwright Tests
Commit Review
Git Commit
Recommend Next Task

A failure at any validation stage blocks the commit.

The Phase 16.1 WhatsApp markup and test failures that existed when this specification was drafted were resolved in MR-1.4 (`d464131`). The local `tests/` suite passes `171 / 0` and is the release gate; root-level `verify-authenticated-pwa.spec.js` is an environment-dependent production smoke check.

13. Risks and Mitigations
Risk	Mitigation
Poor text contrast	Validate actual foreground/background combinations
Dark forms become unreadable	Inspect placeholder, label, border, and focus colors
Lost component hierarchy	Preserve semantic surface roles
CSS regression	Keep changes limited to authorized tokens
Mobile overflow	Run targeted responsive tests
Broken existing features	Preserve JavaScript and run regression tests
Historical design mismatch	Compare results with the Git reference
Unnecessary code changes	Enforce strict single-file task scope
14. Definition of Done

The theme foundation is complete when:

The restored palette is visually consistent.
Existing components remain readable.
Mobile layouts remain functional.
All relevant tests pass.
No unrelated changes are introduced.
Git changes are reviewed.
The completed task is committed.

The next task may be recommended but must not be implemented automatically.

15. Completed Implementation Summary

Status: Complete. No additional dark-theme implementation tasks are required from this specification.

Deliverables
Existing theme audit: contrast annotations recorded in `src/styles/tokens.css` and enforced by Playwright assertions.
Proposed token change list: implemented palette in `src/styles/tokens.css`.
Implemented token changes: committed in `4ac1c91`.
Visual verification results: fresh dark palette and indigo action treatment verified by the Phase 12, 14, and 15 specs.
Responsive testing results: mobile overflow and touch-target checks passed in Phase 14.3, Phase 15.2, and UI overlap tests.
Playwright results: local gate `171 passed / 0 failed`; UI overlap gate `4 passed`.
Git scope review: DR-2 `4ac1c91`, MR-1.4 `d464131`, test alignment `1ebf84f`.

Next recommended task: preserve the theme, contrast, and responsive assertions as future UI changes land, and run the full local `tests/` gate before release.
