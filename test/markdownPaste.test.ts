import { describe, expect, it } from 'vitest'
import { looksLikeMarkdown, markdownToNotesHtml } from '../src/lib/markdownPaste'
import { CLAUDE_PROMPT, copyClaudePrompt } from '../src/lib/claudePrompt'
import { MAX_NOTES, MAX_NOTES_RAW } from '../src/lib/notes'
import { notesVisibleLength, parseNotesHtml } from '../worker/recipe-validation'

const li = (t: string) => `<li><p>${t}</p></li>`

/** The server's strict parser accepts it, and only p, strong, ul, ol and li appear, with no attributes. */
function expectValidNotes(html: string) {
  expect(parseNotesHtml(html)).not.toBeNull()
  expect([...html.matchAll(/<\/?([a-z0-9]+)([^>]*)>/g)].every((m) => ['p', 'strong', 'ul', 'ol', 'li'].includes(m[1]) && m[2] === '')).toBe(true)
  expect(html).not.toMatch(/>\s+</)
}

const reply = [
  '**Chocolate cake**',
  'Oven: 180°C fan',
  '',
  '**Ingredients**',
  '**Cake**',
  '- 200 g plain flour (1 3/4 cups)',
  '- 150 g sugar',
  '**Icing**',
  '- 100 g butter',
  '',
  '**Method**',
  '1. Heat the oven to 180°C fan.',
  '2. Mix the dry ingredients.',
  '3. Bake for 30 mins.',
].join('\n')

describe('markdownToNotesHtml', () => {
  it('converts a Claude-style recipe reply', () => {
    const html = markdownToNotesHtml(reply)
    expect(html).toBe(
      '<p><strong>Chocolate cake</strong></p><p>Oven: 180°C fan</p>' +
      '<p><strong>Ingredients</strong></p><p><strong>Cake</strong></p>' +
      `<ul>${li('200 g plain flour (1 3/4 cups)')}${li('150 g sugar')}</ul>` +
      `<p><strong>Icing</strong></p><ul>${li('100 g butter')}</ul>` +
      '<p><strong>Method</strong></p>' +
      `<ol>${li('Heat the oven to 180°C fan.')}${li('Mix the dry ingredients.')}${li('Bake for 30 mins.')}</ol>`,
    )
    expectValidNotes(html)
  })
  it('handles bold inside list items, with ** or __', () => {
    const html = markdownToNotesHtml('- **Flour:** 200 g\n- __Sugar__ 100 g\n1) Add the **eggs**')
    expect(html).toBe(`<ul>${li('<strong>Flour:</strong> 200 g')}${li('<strong>Sugar</strong> 100 g')}</ul><ol>${li('Add the <strong>eggs</strong>')}</ol>`)
    expectValidNotes(html)
  })
  it('turns headings into bold paragraphs', () => {
    const html = markdownToNotesHtml('# Cake\n\n### **Icing** tips')
    expect(html).toBe('<p><strong>Cake</strong></p><p><strong>Icing tips</strong></p>')
    expectValidNotes(html)
  })
  it('escapes &, < and >', () => {
    const html = markdownToNotesHtml('- Ready in < 30 mins\n- I <3 this & that\n**a > b**')
    expect(html).toBe(`<ul>${li('Ready in &lt; 30 mins')}${li('I &lt;3 this &amp; that')}</ul><p><strong>a &gt; b</strong></p>`)
    expectValidNotes(html)
    expect(parseNotesHtml(html)).toBe('Ready in < 30 minsI <3 this & thata > b')
  })
  it('flattens indented sub-items to one level', () => {
    const html = markdownToNotesHtml('- Sauce\n    - tomatoes\n\t* basil\n1. First\n   2. Second')
    expect(html).toBe(`<ul>${li('Sauce')}${li('tomatoes')}${li('basil')}</ul><ol>${li('First')}${li('Second')}</ol>`)
    expectValidNotes(html)
  })
  it('splits lists at blank lines and when the list type changes', () => {
    expect(markdownToNotesHtml('- a\n\n- b')).toBe(`<ul>${li('a')}</ul><ul>${li('b')}</ul>`)
    expect(markdownToNotesHtml('- a\n1. b\n- c')).toBe(`<ul>${li('a')}</ul><ol>${li('b')}</ol><ul>${li('c')}</ul>`)
  })
  it('accepts the other bullet characters and CRLF line endings', () => {
    expect(markdownToNotesHtml('* a\r\n\u2022 b\r\n+ c')).toBe(`<ul>${li('a')}${li('b')}${li('c')}</ul>`)
  })
  it('keeps mixed pastes: prose, lists and a closing line', () => {
    const html = markdownToNotesHtml('Gran says:\n- use butter\nServe warm')
    expect(html).toBe(`<p>Gran says:</p><ul>${li('use butter')}</ul><p>Serve warm</p>`)
    expectValidNotes(html)
  })
  it('leaves an unmatched ** literal', () => {
    expect(markdownToNotesHtml('2 ** 3 and **open')).toBe('<p>2 ** 3 and **open</p>')
    expect(markdownToNotesHtml('- a ** b')).toBe(`<ul>${li('a ** b')}</ul>`)
  })
  it('never nests bold', () => {
    const html = markdownToNotesHtml('**a __b__ c**')
    expect(html).toBe('<p><strong>a __b__ c</strong></p>')
    expectValidNotes(html)
  })
  it('gives text the notes limits count the same way as the server', () => {
    const html = markdownToNotesHtml(reply)
    expect(notesVisibleLength(html)).toBeLessThan(MAX_NOTES)
    expect(html.length).toBeLessThan(MAX_NOTES_RAW)
  })
})

describe('looksLikeMarkdown', () => {
  it('spots list markers, headings and bold pairs', () => {
    for (const t of ['- a', '  * a', '\u2022 a', '+ a', '1. a', '2) a', '# Title', '###### Title', '**Ingredients**', '__Method__', 'Intro\n- a']) {
      expect(looksLikeMarkdown(t), t).toBe(true)
    }
  })
  it('is false for ordinary text', () => {
    for (const t of ['', 'Just a sentence.', 'Bake at 180C - 20 mins', '-5 degrees', '1.5 cups', '#1 favourite', '*italic* only', '2 ** 3', '**open', 'Ready in < 30 mins', 'a\n\nb']) {
      expect(looksLikeMarkdown(t), t).toBe(false)
    }
  })
})

describe('CLAUDE_PROMPT', () => {
  it('fits the notes limit and has no em dash', () => {
    expect(CLAUDE_PROMPT.length).toBeLessThan(2000)
    expect(CLAUDE_PROMPT).not.toContain('\u2014')
  })
  it('never mentions skills', () => {
    expect(CLAUDE_PROMPT.toLowerCase()).not.toContain('skill')
  })
})

describe('copyClaudePrompt', () => {
  it('writes the prompt and reports success', async () => {
    const written: string[] = []
    const ok = await copyClaudePrompt({ clipboard: { writeText: async (t) => { written.push(t) } } })
    expect(ok).toBe(true)
    expect(written).toEqual([CLAUDE_PROMPT])
  })
  it('reports failure when the browser refuses or there is no clipboard', async () => {
    expect(await copyClaudePrompt({ clipboard: { writeText: () => Promise.reject(new Error('denied')) } })).toBe(false)
    expect(await copyClaudePrompt({})).toBe(false)
  })
})
