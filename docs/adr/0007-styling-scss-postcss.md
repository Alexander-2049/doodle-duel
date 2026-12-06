# ADR-0007: SCSS design tokens + PostCSS pipeline

**Status:** Accepted · 2026-12-06

## Context

The course requires advanced stylesheet techniques and pre/postprocessors. AI-generated UI drifts without a small, strict design system.

## Decision

- **SCSS** (Dart Sass, `@use` modules): design tokens as maps (colours, spacing, radii, typography, motion), functions and mixins
  (breakpoints, projector layout, reduced motion), tokens exported as CSS custom properties for theming (light/dark).
- **PostCSS**: autoprefixer, postcss-preset-env, cssnano (production build).
- A small set of own UI components plus a `/styleguide` page; no Tailwind/UI kit, so the SCSS work stays visible.

## Consequences

- All screens are built from the shared components and tokens; Stylelint enforces conventions.
