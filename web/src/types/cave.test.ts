import { describe, expect, it } from 'vitest'
import {
  CAVE_CATEGORY_LABELS,
  CAVE_CRITICALITY_LABELS,
  CAVE_STATUS_LABELS,
  CERTAINTY_LABELS,
  REACTION_TYPE_LABELS,
  SEVERITY_LABELS,
} from './cave'

// The label tables back dropdowns and badges, and the keys are the values sent to the API
describe('CAVE label tables', () => {
  it.each([
    ['category', CAVE_CATEGORY_LABELS, ['medication', 'food', 'environment', 'other']],
    ['criticality', CAVE_CRITICALITY_LABELS, ['low', 'high', 'indeterminate']],
    ['status', CAVE_STATUS_LABELS, ['active', 'inactive', 'resolved', 'refuted']],
    ['reaction type', REACTION_TYPE_LABELS, ['allergy', 'intolerance', 'unknown']],
    ['severity', SEVERITY_LABELS, ['mild', 'moderate', 'severe']],
    ['certainty', CERTAINTY_LABELS, ['suspected', 'likely', 'confirmed']],
  ])('%s covers exactly the API values', (_name, labels, keys) => {
    expect(Object.keys(labels).sort()).toEqual([...keys].sort())
  })

  it.each([
    ['category', CAVE_CATEGORY_LABELS],
    ['criticality', CAVE_CRITICALITY_LABELS],
    ['status', CAVE_STATUS_LABELS],
    ['reaction type', REACTION_TYPE_LABELS],
    ['severity', SEVERITY_LABELS],
    ['certainty', CERTAINTY_LABELS],
  ])('%s labels are the capitalised keys', (_name, labels) => {
    for (const [key, label] of Object.entries(labels)) {
      expect(label).toBe(key.charAt(0).toUpperCase() + key.slice(1))
    }
  })
})
