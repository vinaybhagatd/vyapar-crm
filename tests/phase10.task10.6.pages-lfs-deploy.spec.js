const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const LFS_POINTER_PREFIX = 'version https://git-lfs.github.com/spec/v1';

test.describe('Phase 10.6 - GitHub Pages LFS deploy', () => {
  test('deploy workflow checks out LFS and guards against pointer models', () => {
    const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'deploy.yml'), 'utf8');

    // The models are Git LFS objects; checkout must fetch them.
    expect(workflow).toContain('uses: actions/checkout@v4');
    expect(workflow).toMatch(/lfs:\s*true/);

    // A pointer model must fail the job instead of publishing a silent fallback site.
    expect(workflow).toContain('Verify LFS models were fetched');
    expect(workflow).toContain('models/det_ppocr_v4.onnx');
    expect(workflow).toContain('models/rec_ppocr_v4_int8.onnx');
    expect(workflow).toContain('-gt 1000000');

    // The Pages source must be "GitHub Actions" for the artifact to be served at all.
    // A manual trigger lets the site be republished after that switch.
    expect(workflow).toMatch(/workflow_dispatch:/);
  });

  test('the working tree holds real model binaries, not LFS pointers', () => {
    const checks = [
      { file: 'models/det_ppocr_v4.onnx', min: 1_000_000 },
      { file: 'models/rec_ppocr_v4_int8.onnx', min: 10_000_000 }
    ];

    for (const { file, min } of checks) {
      const full = path.join(ROOT, file);
      expect(fs.existsSync(full), `${file} is missing`).toBe(true);

      const stat = fs.statSync(full);
      expect(stat.size, `${file} is ${stat.size} bytes; run "git lfs pull"`).toBeGreaterThan(min);

      const head = fs.readFileSync(full).subarray(0, LFS_POINTER_PREFIX.length).toString('utf8');
      expect(head, `${file} is still an LFS pointer`).not.toBe(LFS_POINTER_PREFIX);
    }
  });
});
