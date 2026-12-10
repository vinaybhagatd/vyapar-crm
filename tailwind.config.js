/**
 * ClientHub — Tailwind CSS v3 configuration
 * Task 12.1 · see docs/TASK-12.1-SCAN-SCREEN-SPEC.md
 *
 * Source of truth for utilities; src/styles/tokens.css mirrors the same values
 * as --ch-* custom properties. Keep the two files in sync — no hex is allowed
 * to exist in only one of them.
 *
 * Only `theme.extend` is used, so every stock Tailwind utility keeps working
 * and this config cannot regress the existing capture / CRM / WhatsApp panels.
 *
 * NOTE: vendor/tailwind.css is a prebuilt artefact. Nothing changes on screen
 * until it is rebuilt:
 *
 *   npx tailwindcss -c tailwind.config.js -i tailwind.input.css -o vendor/tailwind.css --minify
 *
 * That rebuild is deliberately a separate, reviewed task.
 */

/** @type {import('tailwindcss').Config} */
module.exports = {
  // Markup is fully static: every class lives in index.html. JS never builds a
  // class name (no className / classList usage), so scanning *.js only produced
  // false positives such as `.shadow` from a code comment in
  // ocr-image-preprocess.js - which is exactly what the flat-design rule forbids.
  content: [
    "./index.html",
  ],

  theme: {
    extend: {
      colors: {
        canvas: "#f5f5f7",
        surface: {
          DEFAULT: "#ffffff",
          subtle: "rgba(0, 0, 0, 0.05)",
          "subtle-hover": "rgba(0, 0, 0, 0.08)",
          sunken: "#0f172a",
          overlay: "rgba(15, 23, 42, 0.55)",
        },
        ink: {
          DEFAULT: "#1d1d1f",
          2: "#48484a",
          3: "#6e6e73",
          invert: "#ffffff",
          "invert-dim": "rgba(255, 255, 255, 0.72)",
          code: "#e6e8ee",
        },
        invert: {
          border: "rgba(255, 255, 255, 0.12)",
          hover: "rgba(255, 255, 255, 0.7)",
        },
        hairline: {
          DEFAULT: "rgba(0, 0, 0, 0.15)",
          soft: "#e8e8e8",
          strong: "#cfcfd4",
        },
        accent: {
          DEFAULT: "#007aff",
          ink: "#0066cc",
          tint: "rgba(0, 122, 255, 0.06)",
          "tint-hover": "rgba(0, 122, 255, 0.12)",
          press: "#0055ad",
        },
        success: {
          bg: "#e7f5ec",
          fg: "#0a6b34",
          border: "#b7e0c6",
        },
        warning: {
          bg: "#fdf3e2",
          fg: "#7a4a05",
          border: "#f0d9ae",
        },
        danger: {
          bg: "#fdeceb",
          fg: "#8f1d18",
          border: "#f3c9c5",
        },
        info: {
          bg: "#e8f1fd",
          fg: "#0b4a8f",
          border: "#c6dcf8",
        },
      },

      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
        code: [
          "ui-monospace",
          "SFMono-Regular",
          "SF Mono",
          "Menlo",
          "Consolas",
          "Liberation Mono",
          "monospace",
        ],
      },

      fontSize: {
        display: ["34px", { lineHeight: "40px", letterSpacing: "-0.02em" }],
        title: ["22px", { lineHeight: "26px" }],
        heading: ["17px", { lineHeight: "22px" }],
        body: ["13px", { lineHeight: "16px" }],
        field: ["16px", { lineHeight: "22px" }],
        "field-sm": ["14px", { lineHeight: "20px" }],
        label: ["11px", { lineHeight: "14px", letterSpacing: "0.04em" }],
        button: ["13px", { lineHeight: "18px" }],
      },

      borderRadius: {
        card: "24px",
        panel: "10px",
        control: "8px",
        inset: "6px",
        pill: "1000px",
      },

      spacing: {
        "ch-1": "4px",
        "ch-2": "8px",
        "ch-3": "13px",
        "ch-4": "20px",
        "ch-5": "32px",
        gutter: "40px",
        card: "20px",
        "section-pt": "13px",
        "section-pb": "32px",
      },

      minHeight: {
        tap: "44px",
      },

      minWidth: {
        tap: "44px",
      },

      boxShadow: {
        // Flat by design: measured source page had zero shadowed elements.
        none: "none",
        flat: "none",
      },

      transitionDuration: {
        ch: "120ms",
      },

      transitionTimingFunction: {
        ch: "cubic-bezier(0.2, 0, 0, 1)",
      },
    },
  },

  plugins: [],
};
