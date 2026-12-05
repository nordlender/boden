---
name: Boden
description: OSI Klatring's gear shed online, browsed as a wall of gear rows.
colors:
  graphite-ground: "#0c0f14"
  graphite-ground-subtle: "#131820"
  graphite-surface: "#161b23"
  graphite-plate: "#1d232c"
  graphite-border: "#242b35"
  graphite-border-strong: "#333c48"
  graphite-border-interactive: "#6a7584"
  frost-text: "#eef1f4"
  frost-text-muted: "#a2abb7"
  org-red: "#a20000"
  on-accent: "#ffffff"
  org-red-bright: "#bd1515"
  coral-text: "#f06a63"
  azure: "#2f6ae0"
  azure-hover: "#2558c4"
  azure-text: "#8ab6ff"
  azure-focus: "#7fb0ff"
  pale-ground: "#f2f3f5"
  pale-ground-subtle: "#e8eaee"
  pale-surface: "#ffffff"
  pale-plate: "#e3e6eb"
  pale-border: "#dcdfe5"
  pale-border-strong: "#c3c8d0"
  pale-border-interactive: "#7a8392"
  ink-text: "#0e1218"
  ink-text-muted: "#525b68"
  org-red-deep: "#850000"
  deep-azure: "#1f5fcc"
  deep-azure-hover: "#184ea8"
  deep-azure-text: "#1a55b8"
  success-dark: "#8fdc55"
  success-light: "#3b7d1c"
  info-dark: "#38c8f0"
  info-light: "#0a7896"
  warning-dark: "#ffb52e"
  warning-light: "#b26a00"
  error-dark: "#ff5f57"
  error-light: "#c4302b"
typography:
  display:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  order-code:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "0.12em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: "-0.02em"
  row-title:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.4
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.55
    letterSpacing: "-0.01em"
  tile-title:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.375
  body:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  body-lead:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
  meta:
    fontFamily: "Schibsted Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "tnum"
rounded:
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  snug: "8px"
  controls: "12px"
  stack: "20px"
  card: "20px"
  region: "24px"
  section: "32px"
  gutter: "16px"
components:
  button-primary:
    backgroundColor: "{colors.org-red}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.org-red-bright}"
    textColor: "{colors.on-accent}"
  button-primary-lg:
    backgroundColor: "{colors.org-red}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.lg}"
    padding: "10px 24px"
    height: "48px"
  button-primary-accent-alt:
    backgroundColor: "{colors.azure}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
    height: "40px"
  button-primary-accent-alt-hover:
    backgroundColor: "{colors.azure-hover}"
    textColor: "{colors.on-accent}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.frost-text}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.graphite-ground-subtle}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.frost-text-muted}"
    rounded: "{rounded.lg}"
    size: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.graphite-ground-subtle}"
    textColor: "{colors.frost-text}"
  chip-category:
    backgroundColor: "{colors.graphite-surface}"
    textColor: "{colors.frost-text}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "36px"
  chip-variant:
    backgroundColor: "transparent"
    textColor: "{colors.frost-text}"
    rounded: "{rounded.full}"
    padding: "8px 16px"
    height: "44px"
  chip-variant-selected:
    backgroundColor: "{colors.org-red}"
    textColor: "{colors.on-accent}"
  input:
    backgroundColor: "{colors.graphite-surface}"
    textColor: "{colors.frost-text}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
    height: "40px"
  card:
    backgroundColor: "{colors.graphite-surface}"
    rounded: "{rounded.xl}"
    padding: "{spacing.card}"
  tile-plate:
    backgroundColor: "{colors.graphite-plate}"
    rounded: "{rounded.xl}"
  badge-neutral:
    backgroundColor: "{colors.graphite-ground-subtle}"
    textColor: "{colors.frost-text-muted}"
    rounded: "{rounded.full}"
    padding: "4px 10px"
  navbar:
    backgroundColor: "{colors.graphite-ground}"
    height: "64px"
---

# Design System: Boden

<!-- impeccable:design-map -->
Name: Boden
Colors: primary: org-red #a20000; secondary: azure #2f6ae0; neutral: graphite-ground #0c0f14; status: success-dark #8fdc55; primary: on-accent #ffffff; primary: org-red-bright #bd1515 (+32 more in the sidecar)
Fonts: Schibsted Grotesk Variable (display, order-code, headline, row-title, title, tile-title, body, body-lead, label, meta)
Spacing: snug 8px, controls 12px, stack 20px, card 20px, region 24px, section 32px, gutter 16px
Radius: md 6px, lg 8px, xl 12px, full 9999px
North Star: "The Gear Wall"
Rules:
- The Photos Carry the Colour Rule. The interface stays graphite (or pale grey) with the org red and its azure complement; the gear photography is where colour lives.
- The Red Voice, Azure Hand Rule. Org red is the club speaking: the one primary action, the current page, links.
- (+4 more)
Elevation:
- Tile lift: 0 14px 28px -12px var(--ui-shadow)
- Tile focus: 0 0 0 2px var(--color-bg), 0 0 0 4px var(--color-focus-ring), 0 14px 28px -12px var(--ui-shadow)
- (+2 more)
Don't:
- Don't build a uniform white product-card grid with a blue call to action; the catalogue is rows of photo plates on graphite.
- Don't put borders or shadows on tiles at rest, or shadows on cards; depth is earned by lift or by floating.
- Don't add a third accent hue or decorative colour; status hues are for status only, and azure is for focus, selection and `.accent-alt` only.
- Don't put an org red primary button on the same screen as a `danger` or `danger-filled` button outside `.accent-alt`; wrap that content in the scope instead (The No Red Beside Red Rule).
- Don't use the accent for focus, selection or native control colour; a red checkbox or focused field reads as an error.
- Don't introduce violet anywhere; the `help` token's violet is a known open item awaiting replacement, not a precedent.
- Don't derive shadow colour from the text colour; use `--ui-shadow`.
- Don't add a second typeface or set display text in a system font.
- Don't stack small uppercase kickers or eyebrows above headings; group labels inside cards are bold sentence case.
Map: src/styles/global.css
Map: docs/styling.md
Map: docs/spacing.md
Full: .impeccable/design-full.md (read a section when you need its detail)
