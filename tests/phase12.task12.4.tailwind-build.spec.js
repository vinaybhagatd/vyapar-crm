/**
 * ClientHub
 * Phase 12.4 - Vendored Tailwind artefact matches the markup
 *
 * Guard for the Task 12.4 rebuild: the sheet under vendor/ must resolve every
 * class the static markup uses, must stay a real Tailwind v3 build, must keep the
 * flat-design rule (no shadow utility), and must ship under a bumped cache name.
 *
 * See docs/TASK-12.4-TAILWIND-REBUILD.md.
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
const tokensCss = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
const sheet = fs.readFileSync(path.join(PROJECT_ROOT, 'vendor', 'tailwind.css'), 'utf8');
const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

/** Class selectors emitted by the built sheet, with CSS escapes resolved. */
function sheetSelectors(css) {
    const names = new Set();
    for (const match of css.matchAll(/\.((?:[a-zA-Z0-9_-]|\\[^a-zA-Z0-9\s])+)/g)) {
        names.add(match[1].replace(/\\(.)/g, '$1'));
    }
    return names;
}

/** Classes declared by the design system. */
function tokenClasses(css) {
    return new Set([...css.matchAll(/^\.(ch-[a-zA-Z0-9_-]+)/gm)].map((m) => m[1]));
}

/** Static class attributes only; `:class` / `x-bind:class` hold Alpine expressions. */
function markupClasses(source) {
    const classes = new Set();
    for (const attr of source.matchAll(/(?<![:@\w-])class="([^"]*)"/g)) {
        for (const cls of attr[1].split(/\s+/)) if (cls) classes.add(cls);
    }
    return classes;
}

test.describe('Phase 12.4 - Tailwind artefact rebuild', () => {

    test('is built from a committed entry point that is not shipped', () => {
        const inputPath = path.join(PROJECT_ROOT, 'src', 'styles', 'tailwind.input.css');
        expect(fs.existsSync(inputPath)).toBe(true);

        const input = fs.readFileSync(inputPath, 'utf8');
        expect(input).toContain('@tailwind base;');
        expect(input).toContain('@tailwind components;');
        expect(input).toContain('@tailwind utilities;');

        // The entry point is a source file: the app must never fetch or precache it.
        expect(sw).not.toContain('tailwind.input.css');
        expect(html).not.toContain('tailwind.input.css');
    });

    test('resolves every class the markup uses', () => {
        const emitted = sheetSelectors(sheet);
        const declared = tokenClasses(tokensCss);
        const used = markupClasses(html);

        expect(used.size).toBeGreaterThan(100);

        const unresolved = [...used].filter((cls) => !emitted.has(cls) && !declared.has(cls));
        expect(unresolved, 'markup references classes that no stylesheet defines').toEqual([]);

        // The design system stays in its own hand-authored sheet.
        for (const cls of declared) expect(sheet).not.toContain('.' + cls);
    });

    test('ships a real Tailwind v3 build', () => {
        // Base layer: preflight + the --tw-* custom property reset.
        expect(sheet).toContain('box-sizing');
        expect(sheet).toContain('--tw-border-spacing-x:0');
        expect(sheet).toContain('.sr-only');

        // Responsive and state variants survive the rebuild.
        expect(sheet).toMatch(/@media\s*\(min-width:640px\)/);
        expect(sheet).toContain('.focus\\:ring-2:focus');
        expect(sheet).toContain('.sm\\:grid-cols-3');

        // A truncated, hand-picked sheet would fail the markup scan above; this
        // asserts the utilities really are emitted, not just the base reset.
        expect(sheetSelectors(sheet).size).toBeGreaterThan(150);
    });

    test('keeps the flat-design rule: no shadow utility is shipped', () => {
        const shadowSelectors = [...sheetSelectors(sheet)].filter((cls) => /^shadow(-|$)/.test(cls));
        expect(shadowSelectors).toEqual([]);

        // The only box-shadow declarations left belong to the ring reset and the
        // flat `none` default carried by the utilities layer.
        const declarations = [...sheet.matchAll(/box-shadow:([^;}]+)/g)].map((m) => m[1].trim());
        for (const value of declarations) {
            expect(value === 'none' || value.includes('--tw-'), `unexpected box-shadow: ${value}`).toBe(true);
        }
    });

    test('stays inside its size budget', () => {
        const bytes = fs.statSync(path.join(PROJECT_ROOT, 'vendor', 'tailwind.css')).size;
        expect(bytes).toBeGreaterThan(8192);   // a real build, not an empty stub
        expect(bytes).toBeLessThan(16384);     // smaller than the 16 KB sheet it replaced
    });

    test('ships the rebuilt sheet under a bumped cache version', () => {
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v20-cache';");
        expect(sw).not.toContain('clienthub-v17-cache');
        expect(sw).toContain('"./vendor/tailwind.css"');
        expect(sw).toContain('"./src/styles/tokens.css"');
    });
});
