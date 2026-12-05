# Task 10.6 — GitHub Pages LFS deploy fix

**Status:** implemented (2026-12-05)
**Scope:** CI workflow only (`.github/workflows/deploy.yml`) + one guard spec

> Written before the change because no Task 10.6 document existed. It records the delivered fix.

---

## Problem

The live site at `https://vinaybhagatd.github.io/vyapar-crm/` has never produced OCR text.

Evidence gathered on 2026-12-05:

| Deployed URL | Response |
| :--- | :--- |
| `/models/det_ppocr_v4.onnx` | 200, **132 bytes**, body `version https://git-lfs.github.com/spec/v1` |
| `/models/rec_ppocr_v4.onnx` | 200, **134 bytes**, LFS pointer |
| `/models/rec_ppocr_v4_int8.onnx` | 404 (not deployed) |

Root cause: `.gitattributes` routes `*.onnx` to Git LFS, so the git tree stores pointer files.
`actions/checkout@v4` does **not** fetch LFS objects unless told to, so the Pages artifact contained
132-byte pointers. ORT received text instead of an ONNX graph, the worker caught the failure and
reported `READY` in fallback mode, and the UI stayed silent — the same "READY but no text" failure
mode already documented for local model-path drift.

## Goal

Deploy the real ONNX binaries, and make a missing LFS fetch fail the deploy instead of publishing a
site that silently cannot scan.

## Non-goals

- No change to application code, models, or `sw.js`.
- No change to the Pages deployment mechanism (still `upload-pages-artifact` + `deploy-pages`).
- No attempt to slim the artifact (the 111.6 MB float recogniser is still uploaded; the runtime only
  fetches the INT8 build).

## Change

```yaml
      - name: Checkout Repository
        uses: actions/checkout@v4
        with:
          # The ONNX models are stored in Git LFS. Without this, the Pages
          # artifact contains 132-byte pointer files and OCR silently falls back.
          lfs: true

      - name: Verify LFS models were fetched
        run: |
          test "$(stat -c%s models/det_ppocr_v4.onnx)" -gt 1000000
          test "$(stat -c%s models/rec_ppocr_v4_int8.onnx)" -gt 1000000
```

## Acceptance criteria

1. `.github/workflows/deploy.yml` checks out with `lfs: true`.
2. A verification step fails the job when either model is a pointer (≤ 1 MB).
3. The guard spec passes locally: the working-tree models are real binaries, not LFS pointers.
4. After push, the deployed `/models/rec_ppocr_v4_int8.onnx` is > 10 MB and
   `/models/det_ppocr_v4.onnx` is > 1 MB.
5. Full gate stays green (60 existing + 2 new).

## Root cause, part 2 — the Pages source was "Deploy from a branch"

The first fix alone did not make scanning work. After `ecf6cdd` deployed successfully, the live
`.onnx` files were *still* 132/134-byte pointers. Diagnosis:

| Evidence | Meaning |
| :--- | :--- |
| `GET /docs/START-TASK.html` → 200, `<meta name="generator" content="Jekyll v3.10.0">` | Jekyll ran. GitHub's artifact deployment never runs Jekyll. |
| That file is not tracked in the repository | It was generated, not uploaded. |
| Two runs per push: `Deploy ClientHub to GitHub Pages` **and** `pages build and deployment` | The second only exists when Pages source is a branch. |
| `gh api repos/.../pages` → `{"build_type":"legacy","source":{"branch":"main","path":"/"}}` | Pages was publishing a Jekyll build of `main`. |

A legacy build copies the branch tree verbatim, and the branch tree stores 132-byte LFS pointers.
The `pages-build-deployment` run finished *after* our artifact deploy and won, so the artifact was
never served. This is why scanning has never worked on the live site at any commit.

Fix (repository setting, applied 2026-12-05):

```text
PUT /repos/vinaybhagatd/vyapar-crm/pages   { "build_type": "workflow" }
# -> {"build_type":"workflow"}
```

`workflow_dispatch:` was added to the workflow so the site can be republished on demand after such a
switch.

## Verification

```bash
node --check tests/phase10.task10.6.pages-lfs-deploy.spec.js
npx playwright test tests/phase10.task10.6.pages-lfs-deploy.spec.js
npx playwright test
```

Remote check after the workflow runs:

```text
GET https://vinaybhagatd.github.io/vyapar-crm/models/rec_ppocr_v4_int8.onnx  -> ~37.6 MB
GET https://vinaybhagatd.github.io/vyapar-crm/models/det_ppocr_v4.onnx      -> ~4.7 MB
```

