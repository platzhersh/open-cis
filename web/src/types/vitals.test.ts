import { describe, expect, it } from 'vitest'
import { getBPStatus, isInNormalRange } from './vitals'

describe('isInNormalRange', () => {
  it.each([
    ['systolic', 90, true],
    ['systolic', 120, true],
    ['systolic', 89, false],
    ['systolic', 121, false],
    ['diastolic', 60, true],
    ['diastolic', 80, true],
    ['diastolic', 59, false],
    ['diastolic', 81, false],
    ['pulse_rate', 60, true],
    ['pulse_rate', 100, true],
    ['pulse_rate', 59, false],
    ['pulse_rate', 101, false],
  ] as const)('%s=%i -> %s (bounds are inclusive)', (type, value, expected) => {
    expect(isInNormalRange(type, value)).toBe(expected)
  })
})

describe('getBPStatus', () => {
  it.each([
    [120, 80, 'normal'],
    [90, 60, 'normal'],
    [121, 70, 'elevated'],
    [110, 81, 'elevated'],
    [139, 89, 'elevated'],
    [140, 70, 'high'],
    [110, 90, 'high'],
    [180, 120, 'high'],
  ] as const)('%i/%i -> %s', (sys, dia, expected) => {
    expect(getBPStatus(sys, dia)).toBe(expected)
  })

  it('high takes precedence over elevated when one value is high and the other elevated', () => {
    expect(getBPStatus(140, 85)).toBe('high')
  })
})
