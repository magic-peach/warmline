# Warmline design plan (redesign, 7 Dec 2026)

**Subject.** Warm introductions: careful, truthful first emails from Indian students to early-stage founders. The thing that makes Warmline different is that every claim links a fact on *your* side to a fact on *theirs*. That link is the one memorable element.

**Feel.** Calm, content-first, like browsing a well-made gallery: the people, companies and drafts do the visual work. Lots of whitespace, hairline borders, crisp type, fast filtering. Taken as a feel, not a layout (no copying of any product's components, logo or copy).

## Colour

| Name | Light | Dark | Role |
|---|---|---|---|
| Paper | `#F5F6F7` | `#111315` | page background, a cool neutral (not cream) |
| Sheet | `#FFFFFF` | `#181B1F` | surfaces: rows, tiles, the letter |
| Graphite | `#17191C` | `#ECEDEF` | text and the primary button |
| Slate | `#5B6069` / `#6B7079` | `#A6ABB3` / `#8B909A` | secondary and tertiary text (AA on paper and sheet) |
| Hairline | `#E3E5E8` | `#2A2E34` | borders and dividers |
| Marigold thread | `#E2A21A` line, `#8A5800` text | `#F2B630` | the evidence thread only: the line joining your fact to theirs, and the "why" marker |

Status colours (public / likely / listed / guess / undeliverable) stay as they were, so meaning doesn't change: green, amber, neutral and red, always with a text label and a mark, never colour alone.

## Type

- **Schibsted Grotesk** for everything in the interface, headings included. A slightly condensed, newsy grotesk, so it isn't the default Inter look. Scale: major third on 16 px. Headings are set tight (−1.5% tracking), with `text-wrap: balance`.
- **Literata** only inside the letter (drafts, follow-ups, answer drafts), because a letter should read like one.

## Layout

```
desktop                                          mobile
┌───────────┬──────────────────────────────┐    ┌──────────────────────┐
│ Warmline  │ Matches          [list|grid] │    │ Warmline        ◐    │
│           │ ┌filters────────────────────┐│    ├──────────────────────┤
│ Start     │ └───────────────────────────┘│    │ Matches              │
│ Matches   │ Siddarth Jain · DrDroid   64 │    │ filters (scroll)     │
│ Compose   │  you  IIT Delhi ●━━━━━● IIT  │    │ Siddarth Jain    64  │
│ Review    │                 their bio    │    │  you ●━━━━━● them    │
│ Outreach  │ ─────────────────────────────│    │ ...                  │
│ Tools     │ Abhinav Chugh · Peoplebox 59 │    ├──────────────────────┤
│ ◐  ⌘K     │  ...                         │    │ Start Match Compose  │
└───────────┴──────────────────────────────┘    │ Outreach Tools       │
                                                 └──────────────────────┘
```

- Left-aligned, one content column (max 72 rem). A quiet sidebar on desktop and a bottom tab bar on mobile. Founder pages and the review queue are reached from the flow; they light up their parent item.
- Matches: a list with hairline dividers by default, or a gallery of bordered tiles. No drop shadows: hierarchy comes from spacing and type, not elevation.
- Radii vary with hierarchy: 12 px for panels, 8 px for controls, full for chips.

## Principles

1. **Spend boldness in one place: the evidence thread.** A marigold line joins "you: IIT Delhi (CV line 6)" to "them: IIT Delhi (ycombinator.com)". Nothing else uses marigold.
2. **One screen per job.** Start, Matches, Founder, Compose, Review, Outreach, Tools. Each has an empty state that says what to do next.
3. **Plain, sentence-case copy.** Buttons say what happens ("Send test to me"), and an action keeps its name through the flow.
4. **Quiet chrome.** No eyebrow labels, no step counters, no arrows on buttons, no mono labels.

## Reviewed against the generic defaults, and revised

- **First idea: a serif display face (Literata) for headings, on a warm off-white.** That's default #1 (cream + high-contrast serif display). *Revised:* the background is a cool neutral, headings are in the grotesk, and the serif is kept only for letters, where it has a reason.
- **First idea: keep the crimson "postmark" accent on buttons and active nav.** A single loud accent on every action reads as the black-plus-one-accent default. *Revised:* primary buttons are graphite, the active nav is a weight change plus a hairline, and colour is reserved for the evidence thread.
- **First idea: a card per founder with a soft shadow.** That's the SaaS card kit. *Revised:* list rows with dividers by default, bordered tiles in gallery mode, and no shadows.
- **Removed:** the "Step 2 of 4" eyebrows above every page heading, and the "A · B" meta strings in rows (now separate, labelled elements).

## Process notes

- Composition (vercel composition-patterns): the draft UI is a compound component (`Draft.Provider` with `Draft.Letter`, `Draft.Checks`, `Draft.SendBar`, `Draft.Coach`, `Draft.Deliverability`, `Draft.FollowUps`). Compose and the review queue are explicit variants that compose different pieces, rather than one component with boolean modes. Draft state lives in the provider.
- Audit (web-design-guidelines, bundled rules): findings fixed or listed in the report. One deliberate deviation: that guide asks for Title Case on buttons, but the brief asks for sentence case, so sentence case wins.
