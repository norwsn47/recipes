import { useEffect, useRef, useState } from 'react'
import { Button } from '@design-system/components'
import { copyClaudePrompt } from '../lib/claudePrompt'

const COPIED_MS = 2500

/** On the add-recipe choices: one button that copies a prompt to paste into Claude. The prompt itself is never shown. */
export function ClaudePromptBox() {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    clearTimeout(timer.current)
    if (await copyClaudePrompt()) {
      setStatus('copied')
      timer.current = setTimeout(() => setStatus('idle'), COPIED_MS)
    } else {
      setStatus('failed')
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Complicated recipe?</p>
      <p className="text-muted-foreground">
        Copy this prompt into Claude with your photo or link. It turns the recipe into simple notes. Paste the reply into Notes.
      </p>
      <Button variant="secondary" onClick={() => void copy()}>{status === 'copied' ? 'Copied' : 'Copy Claude prompt'}</Button>
      <p role="status" className="sr-only">{status === 'copied' ? 'Prompt copied' : ''}</p>
      {status === 'failed' && <p role="alert" className="text-sm font-semibold text-destructive">Could not copy. Please try again.</p>}
    </div>
  )
}
