---
name: "VERITY Design System"
description: "Enterprise SaaS design system for VERITY, a business reputation management and customer trust portal."
---

## Overview

VERITY is a mature, international B2B SaaS platform for business reputation management, customer review operations, and trust analytics. The visual language is **Corporate / Modern Minimalism**—comparable to Linear, Stripe, and Intercom—prioritizing high information density without clutter, crisp typographic hierarchy, clean white surfaces over a cool slate canvas, and disciplined restraint in color and elevation.

Every interface element serves a concrete business workflow. Decorative illustrations, oversized hero cards, heavy shadows, and excessive corner rounding are strictly excluded in favor of scannable data tables, purposeful trend charts, and clear separation between persistent navigation and focused workspace content.

### Do's and Don'ts

- **Do** use crisp 1px `#E3E8F2` borders and subtle tonal contrast (`#F6F8FC` canvas vs. `#FFFFFF` surface) to structure dense information.
- **Do** pair `tabular-nums` with all ratings, review counts, percentages, and timestamps for vertical alignment in tables and KPI strips.
- **Do** distinguish verified data and actual customer metrics from AI-generated insights using explicit badges and surface treatments.
- **Don't** use excessive gradients, glowing accents, oversized cards, or unnecessary decorative illustrations.
- **Don't** use rounded-full pill containers for multi-line cards or large panels; reserve `full` radius for small status badges, avatars, and toggles.
- **Don't** expose secret deletion of genuine negative reviews; moderation workflows use reporting and formal review requests.

---

## Colors

The palette anchors on VERITY's authoritative cobalt blue (`#2457D6`) paired with deep navy (`#192D59`) and cool slate neutrals (`#F6F8FC` canvas, `#FFFFFF` cards, `#19243A` primary ink). Semantic rating colors (`#16865D` positive, `#D99532` medium, `#D9534F` negative) are reserved strictly for review ratings, sentiment indicators, and status feedback.

```yaml
colors:
  primary: "#2457D6"
  on-primary: "#FFFFFF"
  primary-hover: "#173EAA"
  primary-dark: "#192D59"
  primary-light: "#EAF0FF"
  on-primary-light: "#192D59"
  background: "#F6F8FC"
  on-background: "#19243A"
  surface: "#FFFFFF"
  on-surface: "#19243A"
  surface-subtle: "#F9FAFD"
  surface-hover: "#F1F5FB"
  secondary-text: "#5A657A"
  muted-text: "#737E91"
  border: "#E3E8F2"
  border-strong: "#CBD5E6"
  positive: "#16865D"
  on-positive: "#FFFFFF"
  positive-light: "#E8F5EF"
  on-positive-light: "#0F5C40"
  medium: "#D99532"
  medium-text: "#9A6310"
  medium-light: "#FEF5E7"
  on-medium-light: "#7A4E0B"
  negative: "#D9534F"
  on-negative: "#171717"
  negative-text: "#B8322E"
  negative-light: "#FDECEC"
  on-negative-light: "#8C2320"
```

---

## Typography

**Inter** serves as both the headline and body typeface for its neutral geometric precision, tall x-height, and crisp legibility at 12px–14px in dense tables and navigation rails. **Source Code Pro** is paired for transaction references, API keys, and monospace identifiers.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.15px
  body-lg:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

---

## Layout & Spacing

The application shell uses a persistent collapsible left sidebar (`248px` expanded, `68px` collapsed on desktop; slide-over drawer on mobile/tablet) paired with a sticky `60px` top header bar and a fluid main content grid (`24px` outer padding on desktop, `16px` on mobile). A strict `4px` base unit governs all component padding and grid gaps.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 20px
  card-pad: 20px
  section: 24px
  page-margin: 24px
```

---

## Elevation & Depth

Hierarchy relies on **low-contrast structural outlines** (`1px solid #E3E8F2`) and **tonal surface separation** (`#FFFFFF` cards sitting on `#F6F8FC` workspace ground) rather than heavy drop shadows. Subtle ambient shadows (`0 1px 2px rgba(25, 36, 58, 0.04)`) are used sparingly on cards, while elevated popovers, dropdown menus, and slide-over drawers use a slightly crisper shadow (`0 8px 24px rgba(25, 36, 58, 0.08)`).

---

## Shapes

Corner radii are disciplined and architectural—never bubbly or overly rounded—to reinforce enterprise credibility.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 10px
  full: 9999px
```

---

## Motion & Micro-interaction

Interactions are crisp, immediate, and functional. Hover states, tab switches, and sidebar toggles resolve quickly without decorative bounce.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

---

## Voice & Content Strategy

- **Tone of voice:** Direct, analytical, and trustworthy. Copy speaks in clear business terms ("Response Rate", "Verified Purchase", "Pending Responses") rather than marketing buzzwords.
- **Capitalisation:** Sentence case for descriptions, table cells, and notifications; Title Case for navigation items, page titles, and primary KPI labels.
- **Button and action labels:** Action-oriented verb phrases (`Invite Customers`, `Respond to Review`, `Export CSV Report`, `View Public Profile`).
- **Numbers, dates, and units:** Use `tabular-nums` for all metrics, percentages (`92%`), ratings (`4.6 / 5`), and dates (`Dec 15, 2026`). Clearly label demonstration metrics where appropriate.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
