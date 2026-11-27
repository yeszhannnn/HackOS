import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Teach tailwind-merge our custom type scale; otherwise `text-caption` is read as a colour and
// silently dropped when combined with `text-ink-70` etc.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['display', 'hero', 'num', 'h1', 'h2', 'body', 'label', 'caption'] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
