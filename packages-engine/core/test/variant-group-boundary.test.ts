import { readFile } from 'node:fs/promises'
import { expandVariantGroup } from '@unocss/core'
import MagicString from 'magic-string'
import { describe, expect, it } from 'vitest'

describe('variant group boundary fixture', () => {
  it('matches the baseline character for character', async () => {
    const source = await readFile('./packages-engine/core/test/fixtures/variant-group-boundary.txt', 'utf8')
    const expected = await readFile('./packages-engine/core/test/fixtures/variant-group-boundary.expected.txt', 'utf8')
    expect(expandVariantGroup(source)).toBe(expected)
    expect(expandVariantGroup(new MagicString(source)).toString()).toBe(expected)
  })
})
