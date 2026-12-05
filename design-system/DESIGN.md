# Outbuild design system
Last updated: 5 December 2026

A starter template, not a fixed spec. This is the design system every new project starts from: the rules for using `tokens.css` and `components/`. The kit is copied into each project, and from then on the project's copy is edited directly to suit it (colours, type, components, rules). Every UI agent reads this file, so keep it accurate when you change things; there is no separate project `DESIGN.md`.

## Principles in one line each
Flat, white, one green, generous space, big confident type. Restraint over richness; one primary action per screen; the UI frames the content.

## Colour
- **Background and surfaces are pure white** (`background`, `card`, `popover`, `sidebar`). The warm off-white (`muted`, `secondary`) is for small supporting areas only: table headers, quiet fills.
- **Green (`primary`, `#2D6A4F`, the Munro Tracker green) is the only interactive colour.** Buttons, links, active states, focus ring. Nothing else that is tappable is coloured.
- **Light green tint (`accent`)** is for hover, selected and highlighted fills. Text on it uses `accent-foreground`.
- **Amber-orange (`highlight`, `#FCA106`)** is for small highlights only: badges, a key data point, one chart series. Never body text, never a button or link. Dark text on it (`highlight-foreground`), never white.
- **Rust (`destructive`)** is for errors and destructive actions only.
- **Festive red (`festive`, `#A01820`) is a seasonal accent**, not a brand colour: a rare, one-off emphasis for time-limited surfaces (the Christmas tile and its decorations, and the floating + button, December only). Use it as a fill only, never for links, errors or text on white. Text on it: `festive-foreground` (white) for titles and the + glyph, `festive-muted-foreground` (`#F8DCDC`) for secondary lines. Classes: `bg-festive text-festive-foreground` and `text-festive-muted-foreground`. Distinct from the rust `destructive`, which stays for errors. In December it is also the fill of the floating + button on Home and on the Christmas page (owner decision, 5 December 2026); the button returns to primary green afterwards.
- **Ice (`ice`, `#D6ECF3`)** is a pale icy blue for the shaded underside of snow caps on the seasonal decorations. Decorative only: never text, icons, borders or any UI. Classes: `fill-ice`, `stroke-ice`, `bg-ice`. About 1.2:1 on white by design, so a snow shape must never rely on it alone for meaning.
- Text: `foreground` for content, `muted-foreground` for secondary text. Both pass 4.5:1 on white.

## Contrast (checked)
Text at least 4.5:1; icons, control borders, focus rings and chart series at least 3:1. The one exception is the amber highlight (`highlight`, `#FCA106`, about 2:1 on white): it is a fill colour, always carries dark text (8.4:1), and an amber chart series needs a direct label or a thin dark outline. `border` (about 1.5:1) is decorative only (card outlines, dividers); form fields use `input` (3.8:1). The system is light only: there is no dark mode.

On `festive` (`#A01820`; WCAG ratios computed by hand): white text 7.9:1, `festive-muted-foreground` text 6.1:1. At `hover:bg-festive/90` over white these are about 6.7:1 and 5.2:1. The red itself against the white page is 7.9:1. The white + glyph on the red button is 7.9:1 (needs 3:1). The focus ring stays the green `ring` (`#2D6A4F`) and is drawn as an outline in the offset gap (`outline-offset-2`), which shows the white page: ring against the white gap is 6.4:1 (needs 3:1), and the red button against the white page is 7.9:1. Ring directly against the red would only be about 1.2:1, so the offset gap must be kept on this button.

## Shape and depth
- Flat. No shadows on cards or static surfaces (all shadow tokens are zero). Only `shadow-float` (dialogs, popovers) casts a shadow.
- No gradients, no blur or glass effects, anywhere (including charts: solid fills only).
- Controls use `rounded-lg` (0.375rem, squarish). Pills (badges) use `rounded-full`. Never a large radius on a large element.

## Type
- Bricolage Grotesque (loaded by `tokens.css`), falling back to the system font stack.
- Body 17px. Headings bold (700) with slightly negative tracking; h1 scales from 32px to 44px. Small labels are uppercase, semibold, slightly tracked (`SectionLabel`).
- Character comes from weight and scale. At most four weights.

## Layout and touch
- Design for a phone first, one hand. Tap targets at least 44px (`min-h-11`); inline links get padding so they reach it too.
- One primary action per screen; secondary actions are `secondary` or `ghost` buttons.
- White space separates and groups; it is never filler.

## Components (`components/`)
`Button`, `Input`, `Textarea`, `Field` (label, hint, error, wired for screen readers), `SectionLabel`, `Card`, `Badge`, `Banner`, `Dialog` (focus trap, Escape, focus return), `PageHeader` (title can never overlap the side buttons), `OutbuildMark`. Reuse these before writing new ones; a new component follows the same rules.

## The Outbuild mark
Every Outbuild app shows `OutbuildMark` on its home screen: app name in heavy weight, "by Outbuild ↗" in regular weight and the muted colour, linking to https://outbuild.uk in a new tab.

## Deliberate choices
Where this system departs from the general Outbuild design language on purpose, so it is not re-argued later:
- **A distinctive typeface** (Bricolage Grotesque) is used throughout, instead of the system font stack.
- **All headings are bold (700)**, not only the single most important text on a screen.
- **Body text is 17px**, and headings are large, for readability outdoors and a confident, IKEA-like feel.
- **Two accents beyond the brand green:** the amber highlight and the error rust, each with a defined job.
- **A seasonal festive red** for the Christmas tile (owner decision, 5 December 2026), widened the same day to the floating + button in December. It is a third accent, restricted to those time-limited surfaces; it bends "one brand colour does the work" on purpose and should not spread. The pale `ice` blue is its decorative companion (snow shading only).
- **Light only.** There is no dark mode.
- **Family Recipes shows the Outbuild mark in the settings pop-up**, not on the home screen (owner decision, 18 October 2026).
- **Home meal tiles use the muted surface** with no border (owner decision, 31 October 2026); only the Everything tile is outlined and Favourites is primary green. Text on them passes contrast; the tile edge itself is deliberately soft.
