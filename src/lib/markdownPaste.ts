// Turns pasted markdown (what Claude's copy button puts on the clipboard as plain text) into the notes HTML
// subset: p, strong, ul, ol, li, no attributes, and no whitespace between tags. Pure: no Tiptap import.
// List items hold a paragraph (<li><p>..</p></li>), as the editor and worker/recipe-validation.ts expect.
import { escapeText } from './notes'

const BULLET = /^[-*\u2022+]\s+(.+)$/
const NUMBERED = /^\d+[.)]\s+(.+)$/
const HEADING = /^#{1,6}\s+(.+)$/
const BOLD_PAIR = /\*\*(?=\S)(.+?)(?<=\S)\*\*|__(?=\S)(.+?)(?<=\S)__/

/** True when plain text reads like markdown: a list line, a heading, or a bold pair. */
export function looksLikeMarkdown(text: string): boolean {
  if (BOLD_PAIR.test(text)) return true
  return text.split(/\r\n|\r|\n/).some((line) => {
    const t = line.trim()
    return BULLET.test(t) || NUMBERED.test(t) || HEADING.test(t)
  })
}

/** Escapes the text, then turns **x** and __x__ into <strong>. An unmatched ** or __ stays as typed. */
function inline(text: string): string {
  return escapeText(text).replace(new RegExp(BOLD_PAIR.source, 'g'), (_m, a: string | undefined, b: string | undefined) => `<strong>${a ?? b}</strong>`)
}

/** Converts markdown text to notes HTML. Sub-items are flattened to one list level. */
export function markdownToNotesHtml(text: string): string {
  const out: string[] = []
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null
  const flush = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li><p>${i}</p></li>`).join('')}</${list.tag}>`)
    list = null
  }
  const addItem = (tag: 'ul' | 'ol', body: string) => {
    if (list && list.tag !== tag) flush()
    if (!list) list = { tag, items: [] }
    list.items.push(inline(body))
  }
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim()
    let m: RegExpExecArray | null
    if (line === '') flush()
    else if ((m = HEADING.exec(line))) {
      flush()
      // A heading is already bold, so any ** or __ inside it is dropped rather than nested.
      out.push(`<p><strong>${escapeText(m[1].replace(/\*\*|__/g, ''))}</strong></p>`)
    } else if ((m = BULLET.exec(line))) addItem('ul', m[1])
    else if ((m = NUMBERED.exec(line))) addItem('ol', m[1])
    else {
      flush()
      out.push(`<p>${inline(line)}</p>`)
    }
  }
  flush()
  return out.join('')
}
