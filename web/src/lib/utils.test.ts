import { describe, expect, it } from 'vitest'
import { cn } from './utils'

describe('cn', () => {
  it('joins class names and drops falsy values', () => {
    const hidden = false as boolean
    expect(cn('a', hidden && 'b', undefined, 'c')).toBe('a c')
  })

  it('lets later Tailwind classes override conflicting earlier ones', () => {
    expect(cn('p-2 text-red-500', 'p-4')).toBe('text-red-500 p-4')
  })
})
