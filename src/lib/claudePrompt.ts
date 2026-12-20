// The prompt people copy into Claude to turn a complicated recipe (photo, screenshot or link) into simple notes.
// Kept under the 2,000 character notes limit so that Claude's reply is likely to fit as well.

export const CLAUDE_PROMPT = `Turn this recipe (photo, screenshot or link) into clean notes for a recipe app.
- First line: the recipe name in bold. If it uses an oven, the next line is "Oven: 180°C fan" (list each temperature in order).
- Bold "Ingredients", then a bulleted list with one ingredient per bullet. If the recipe has groups (pastry, filling, sauce, spice mix), give each group a bold sub-heading and its own list.
- Bold "Method", then a numbered list with one short step each. Keep every temperature, time and doneness cue.
- Dry ingredients in grams, never cups, dl or ml, with the original measure in brackets, e.g. "580 g plain flour (4 cups)". Liquids in ml. Keep tsp and tbsp; a dessertspoon becomes tbsp. Fractions as decimals. Round converted amounts over 100 to the nearest 10; amounts already in grams stay as printed.
- Per dl: plain flour 60 g, sugar 90 g. Per US cup: plain flour 120 g, sugar 198 g, packed brown sugar 213 g; butter 113 g and cocoa 42 g per half cup. If the recipe uses cups, ask me the cup size first (default Norwegian, 240 ml) unless the card states it.
- On a scan with handwriting, use the printed recipe and list the handwritten tips under bold "Notes".
- If anything is unreadable, say so under Notes; don't guess.
- Use only bold, bullets and numbered lists: no headings, tables or emoji. Stay under 2,000 characters.`

/** The part of the browser we need, so it can be faked in tests (the same idea as share.ts). */
export interface ClipboardEnv {
  clipboard?: { writeText(text: string): Promise<void> }
}

/** Copies the prompt. Resolves true on success and false when there is no clipboard or the browser refuses. */
export async function copyClaudePrompt(nav: ClipboardEnv | undefined = typeof navigator === 'undefined' ? undefined : (navigator as ClipboardEnv)): Promise<boolean> {
  try {
    if (!nav?.clipboard) return false
    await nav.clipboard.writeText(CLAUDE_PROMPT)
    return true
  } catch {
    return false
  }
}
