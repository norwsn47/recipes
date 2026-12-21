# CHANGELOG.md
Last updated: 21 December 2026
> A record of decisions, reversals and notable behaviour changes, newest first. Git history is the full record of everything else, so most changes need no entry here.
> Whenever you add an entry, update the "Last updated:" date above.

---

## 21 December 2026 - Sign-in open to any Google account
- Reversal (owner): the Google app is published (no longer Testing mode), so anyone with a Google account can sign in, with no guest list. This replaces the 11 October decision. Every signed-in user can see every recipe, edit any recipe and upload files (deleting stays with the author and the owner); the owner accepted this after being told strangers could change recipes and use shared storage.
- Behaviour change: a public privacy policy at `/privacy` (static `public/privacy.html`), and the sign-in screen describes the app and links to it, as Google's brand verification requires. The "Only available to members added by the site owner" line is gone. Google Branding: home `https://recipes.outbuild.uk`, privacy `https://recipes.outbuild.uk/privacy`, authorised domain `outbuild.uk`, logo = the green "R" app icon.

## 21 December 2026 - Anyone can edit any recipe
- Reversal (owner): any signed-in user can edit any recipe, including its tags, link, notes and files. Deleting a recipe stays with the author and the site owner. An editor can remove only files they uploaded; the author and the owner can remove any. "Added by" never changes on edit, and edits never count towards anyone's recipe cap.
- Behaviour change (owner): the recipe page shows "Last edited by <first name>, <date>" after any edit, including by the author (migration 0010 adds `recipes.last_edited_by`; must be applied to remote D1 before merging). Recipes edited before this have no editor recorded and show nothing. It is on the recipe page only, never in lists or `/r/:id`.

## 20 December 2026 - Copy Claude prompt and markdown paste in Notes
- Behaviour change (owner): the "Add a recipe" choices screen has a "Copy Claude prompt" button (the prompt itself is never shown; text in `src/lib/claudePrompt.ts`). People paste it into Claude with a photo or link to get simple notes in the app's format.
- Behaviour change (owner): pasting plain-text markdown into Notes (Claude's copy button) becomes real bold, bullets and numbered lists. Headings become bold lines and sub-bullets are flattened. Pastes that carry HTML, and plain text that is not markdown, paste as before.

## 19 December 2026 - Site owner can edit and delete any recipe
- Reversal (owner): the "no admin role" rule gets one exception. The account whose verified Google email matches the `OWNER_EMAIL` Worker secret can edit and delete every recipe; everyone else still changes only their own. The address is a Cloudflare secret, not in the public repo; with it unset nobody has the override. The author and "Added by" stay unchanged, and files the owner uploads count against the owner's storage.

## 5 December 2026 - Recipe limit raised to 500 per person
- Decision (owner): the per-user recipe cap goes from 50 to 500 (in-code default; `MAX_USER_RECIPES` can still override it). File storage stays capped at 100 MB per user and 5 GB overall. Note: the recipe list returns at most 1,000 rows in total (`MAX_LIST_ROWS`), so past that the oldest recipes would drop off lists.

## 5 December 2026 - Occasion tag and a seasonal Christmas tile
- Behaviour change (owner): recipes gain a third, optional tag layer, Occasion (fixed list in code, currently Christmas only), because Christmas recipes are also Dinner, Dessert or Baking. Migration 0009 adds `recipe_occasions`; apply it to remote D1 after 0008 and before merging.
- Decision (owner): the Lunch tile is removed from the home grid only (nothing was filed under it). Lunch stays a meal tag on the form, in filters and at `/meals/lunch`.
- Decision (owner): a festive red Christmas tile sits before Everything during December only (device local date); out of season Everything spans full width. `/occasions/christmas` works all year by link. The red (`--festive`) is a seasonal accent for this tile only.
- Behaviour change (owner): in December the app plays a few seconds of falling snow on every load (canvas overlay, tap to dismiss, skipped with reduced motion), and adds snow caps to the Christmas tile and the + button (which turns festive red on Home and the Christmas page), plus a candy-cane stripe and snow dusting under the Christmas page heading. Our own drawings, not stock artwork.

## 28 November 2026 - Share preview shows the title only
- Decision (owner): `/r/:id` link previews drop the image and the "meals · food types · time · Family Recipes" description, and the query reads only the title. Chat apps now show the recipe name in bold and the web address. `public/og-image.png` and `npm run og-image` stay in place, unused, in case the image comes back.

## 28 November 2026 - Notes become rich text
- Behaviour change (owner): recipe notes are edited in a simple WYSIWYG editor (Tiptap) with Bold, Bulleted list and Numbered list, and shown with that formatting. Nothing else is allowed (no italics, headings, links, images or pasted styles). Stored in the existing `notes` column as an HTML subset (p, strong, ul, ol, li, br; no attributes); old plain-text notes still display and edit unchanged.
- Decision (owner): the 2,000-character limit counts visible text only; stored markup is capped separately at 8,000 characters. Migration 0008 rebuilds `recipes` and its child tables to relax the old 2,000 CHECK on the stored string (the brief had said no schema change; the CHECK made that impossible). It must be applied to remote D1 before merging.
- Decision: a trimmed value is HTML only if it starts with `<p>`, `<ul>` or `<ol>`; anything else is plain text and is only ever rendered as text.

## 11 November 2026 - "Recently viewed" on Home
- Decision (owner): Home's "Recently added" becomes "Recently viewed": the signed-in person's 3 most recently opened recipes, stored server-side (migration 0007, `recipe_views`) so it follows them across devices. With nothing viewed yet, Home falls back to the 3 newest, labelled "Recently added". Opening a recipe page records the view; it is not rate-limited and never blocks the page.

## 31 October 2026 - Filter ticklists, + on list pages, "Recently added"
- Reversal (owner): list-page filter chips open a dropdown ticklist below the chip instead of a bottom sheet. Still one value per filter.
- Decision (owner): the + button appears on every list page; from a meal page it pre-selects that meal on the add form. "Just added" on Home is renamed "Recently added".

## 31 October 2026 - Home screen redesigned into tiles and list pages
- Decision (owner): Home becomes a search box, a tile grid (Favourites, five meals, Everything) and "Just added" (3 newest across everyone). Each tile opens a list page (`/meals/:meal`, `/everything`, `/favourites`) with plain rows, dropdown filter chips in a bottom sheet, filters kept in the URL query, and "‹ All meals" in the header. The recipe page's back link names where you came from. "All recipes" wording becomes "All meals".
- Reversal: the meal chip row, the Favourites chip, and the "More filters" panel on Home are removed; Home has no filters. Favourites can no longer be combined with every other filter: its page offers Meal and Time only. The share button leaves the list (it stays on the recipe page).

## 31 October 2026 - Categories replaced by two tag layers: Meal and Food type
- Decision (owner): the single category list is replaced by Meal (required, several allowed: Breakfast, Lunch, Dinner, Dessert, Baking) and Food type (optional, several allowed: Chicken, Fish, Pork, Beef, Lamb, Vegetarian). "Other" is dropped. Home filters: meal chips in the main row, food type under "More filters". API fields are `meals` and `foodTypes`; the share preview lists meals then food types.
- Data mapping (migration 0006): Chicken, Fish, Pork, Beef, Lamb -> meal Dinner and the same food type; Breakfast, Dessert, Baking -> the same meal; a recipe with no meal (e.g. only Other) -> Dinner; Other rows removed.

## 18 October 2026 - API no longer sends full names or user ids
- Behaviour change (audit fix): recipe list and detail responses now send the author's first name only (in `addedBy`) plus `canEdit`. The full Google display name, `ownerId`, `hasLink`, `hasNotes` and `updatedAt` are no longer sent. The UI already showed only first names.

## 18 October 2026 - Recipe sharing; one signed-out preview route (reverses "no signed-out viewing", narrowly)
- Reversal (owner decision): `GET /r/:id` works without a session so a shared link shows a preview in WhatsApp and similar apps. It exposes only the recipe's title, categories and time label, then redirects to `/recipes/:id`, which still needs sign-in. Everything else, including sign-in rules and the Google test-user model, is unchanged.
- Share button on cards and the recipe page: native share sheet, else copy the link ("Link copied"), else show the link to copy by hand. Sign-in screen now says "Only available to members added by the site owner."

## 18 October 2026 - Graduated to the iteration phase
- v1 is live at https://recipes.outbuild.uk, one person decides scope, and work now arrives as small requests, with the PRD being updated after the code. So the project moved from the build phase to the iteration phase.
- Retired: PRD.md and the product-owner agent (removed from the project-manager's agent list and the date hook). The code, tests, CLAUDE.md, BACKLOG.md and this log are now the record.
- Salvaged into CLAUDE.md "Project-specific rules": an "Out of scope" list and a "Product rules" list (copy rules, single-select category filter, personal favourites, units and limits, Outbuild mark placement, Google Fonts, deploy order, local testing browsers). Accepted risks were already in BACKLOG "Known and accepted"; the visibility-notice line was corrected.

## 18 October 2026 - Personal favourites; home screen layout; Outbuild mark moved
- Personal favourites: a heart on each card and recipe page, and a "♡ Favourites" chip at the start of the filter row that combines with category, time and search.
- Home screen: search (icon, no label), one scrolling chip row (Favourites, divider, All, categories), time behind "More filters", then the list.
- Owner decision, departing from design-system/DESIGN.md: the "by Outbuild" mark is shown in the settings pop-up, not on the home screen.

## 18 October 2026 - Category filter is one at a time; header and settings
- Reversal (owner decision): the list's category filter selects one category at a time (tap another to switch, tap again for All), in a single sideways-scrolling row. Recipes can still have several categories.
- Header shows the app name on the left and a settings icon on the right; Sign out moved into a settings pop-up with a short description of the app.

## 11 October 2026 - Quick-add flow; link title lookup (reverses "link scraping out of scope", title only)
- Reversal (owner decision): the add screen now starts with "Paste a link" or "Add photo or file", and a pasted link gets a suggested recipe name. The server fetches the page once and reads only the title (og:title, then a small JSON-LD Recipe name, then the page title), as plain text of at most 100 characters. Nothing else is read, and nothing is stored, cached or logged. Importing ingredients, method, images or descriptions stays out of scope.
- The lookup is an authenticated, CSRF-protected endpoint with its own limit of about 10 per minute per user, http/https and default ports only, private and reserved hosts refused, at most 3 redirects, about 4 seconds, and 64 KB read. Failures leave the name guessed from the link's last path segment, with no error shown.
- Time tags are shown as "< 30 mins", "1 hr" and "1 hr +" everywhere; the stored values are unchanged. Categories and the time tag on add and edit are toggle chips. Notes sit behind "Add notes".

## 11 October 2026 - Sign-in limited to Google test users; app live
- Reversal (owner decision): the Google app stays in Testing mode permanently, so only test users the owner adds in Google Cloud Console can sign in. This replaces "any Google account may sign in". No Google publishing, Branding page or privacy policy needed.
- Live at https://recipes.outbuild.uk as Cloudflare Worker "recipes", deployed from GitHub main by Workers Builds. D1 database family-recipes-db created (WEUR).

## 11 October 2026 - TypeScript 6.0 with typescript-eslint
- TypeScript moved from 7.0 to 6.0 (owner decision) so typescript-eslint can be added; it supports TypeScript below 6.1 only. Lint now covers .ts/.tsx files.

## 11 October 2026 - Design system imported through a typed alias
- Components are imported as `@design-system/components` (Vite alias to the real components, TypeScript paths to design-system/types), because relative imports of the .jsx files are untyped and make className required. The design-system folder is still used in place and unmodified.
- Tests run against compatibility date 2026-08-22 (the test pool's workerd limit); wrangler.jsonc keeps 2026-10-11. vitest is pinned to ^4.1 to match the pool.

## 11 October 2026 - Stack locked; usage limits reinstated; own session cookie
- Stack: React 18, Vite and Tailwind v4 single-page app on one Cloudflare Worker (static assets plus /api/*), with D1 and R2. wrangler approved as a dev dependency (wrangler only).
- Reversal: the earlier "no caps or rate limiting" decision is replaced. Limits now: 5 GB global storage, 100 MB and 50 recipes per user, about 20 writes per minute per user, plus the existing file and recipe limits. Reason: small family app, very low expected use, and R2 can bill overage.
- Sessions: the Google ID token is verified once at sign-in, then the app issues its own session cookie backed by a D1 sessions table (replaces verifying the Google token on every request).
- HEIC is stored as is: Safari previews it, other browsers get a download.

## 11 October 2026 - In-app Google sign-in replaces Cloudflare Access
- Decided by the user: the server verifies the Google ID token itself. Cloudflare Access is dropped.
- Why: with open sign-in, Access seats (assumed free cap of 50, unverified) could be filled by strangers and lock out the real group. Still auth work: no auth build without explicit user confirmation.
- Also decided: no caps or rate limiting, manual moderation by the owner, no visibility notice (recorded as accepted risks in BACKLOG and PRD).

## 11 October 2026 - Open Google sign-in (no email allowlist)
- Decided by the user: any Google account may sign in, after being warned that anyone with the link can view all recipes and upload files, of spam/abuse risk, and that they are responsible for hosted content. Edit and delete own recipes only still applies.
- Reverses the earlier Cloudflare Access plus email allowlist approach. The Access approval was conditional on Google SSO and an allowlist; with open sign-in the seat cap makes Access a poor fit. Sign-in layer is reopened (see PRD open questions).

<!-- Format:
## [date] - [decision or change]
- [what was decided or changed, and why]
- [any deviation from what was asked, or from the PRD in the build phase]
-->
