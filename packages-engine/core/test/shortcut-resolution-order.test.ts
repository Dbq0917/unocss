import { createGenerator } from '@unocss/core'
import presetWind3 from '@unocss/preset-wind3'
import { describe, expect, it } from 'vitest'

async function createUno() {
  return await createGenerator({ presets: [presetWind3()] })
}

// The compile-class transformer registers every short class name as a static
// shortcut and keeps mutating `uno.config.shortcuts` after resolution. These
// cases pin the ordered resolution contract of that path, including the fast
// indexed lookup used by the resolver.
describe('shortcut resolution order and indexing', () => {
  it('keeps declaration order when a dynamic shortcut precedes a static one', async () => {
    const uno = await createUno()
    uno.config.shortcuts.push(
      [/^mix-dynamic-first$/, () => 'text-red-500'],
      ['mix-dynamic-first', 'p-4'],
    )

    const { css, matched } = await uno.generate(['mix-dynamic-first'], { preflights: false })
    expect([...matched]).toEqual(['mix-dynamic-first'])
    expect(css).toContain('color:rgb(239 68 68')
    expect(css).not.toContain('padding:1rem;')
  })

  it('keeps declaration order when a static shortcut precedes a dynamic one', async () => {
    const uno = await createUno()
    uno.config.shortcuts.push(
      ['mix-static-first', 'p-4'],
      [/^mix-static-first$/, () => 'text-red-500'],
    )

    const { css } = await uno.generate(['mix-static-first'], { preflights: false })
    expect(css).toContain('padding:1rem;')
    expect(css).not.toContain('rgb(239 68 68')
  })

  it('lets the first duplicate static key win', async () => {
    const uno = await createUno()
    uno.config.shortcuts.push(
      ['duplicated-key', 'p-4'],
      ['duplicated-key', 'text-red-500'],
    )

    const { css } = await uno.generate(['duplicated-key'], { preflights: false })
    expect(css).toContain('padding:1rem;')
    expect(css).not.toContain('rgb(239 68 68')
  })

  it('only matches prefixed shortcuts with their prefix', async () => {
    const uno = await createUno()
    uno.config.shortcuts.push(
      ['widget', 'p-4', { prefix: 'app-' }],
      ['multi', 'p-2', { prefix: ['a-', 'b-'] }],
      [/^dynwidget$/, () => 'm-2', { prefix: 'x-' }],
    )

    const result = await uno.generate([
      'app-widget',
      'widget',
      'a-multi',
      'b-multi',
      'multi',
      'x-dynwidget',
      'dynwidget',
    ], { preflights: false })

    expect([...result.matched].sort()).toEqual([
      'a-multi',
      'app-widget',
      'b-multi',
      'x-dynwidget',
    ])
    expect(result.css).toContain('.app-widget{padding:1rem;}')
    expect(result.css).toMatch(/\.a-multi\s*,\s*\.b-multi\{padding:0\.5rem;\}/)
    expect(result.css).toContain('.x-dynwidget{margin:0.5rem;}')
  })

  it('continues to later entries when a matched dynamic shortcut yields empty content', async () => {
    const uno = await createUno()
    uno.config.shortcuts.push(
      [/^cont-(\d+)$/, ([, index]: RegExpMatchArray) => (index === '0' ? '' : undefined)],
      ['cont-0', 'p-4'],
      [/^chain-(\d+)$/, ([, index]: RegExpMatchArray) => (index === '1' ? undefined : 'p-2')],
      [/^chain-(\d+)$/, ([, index]: RegExpMatchArray) => `m-${index}`],
    )

    const fallback = await uno.generate(['cont-0'], { preflights: false })
    expect(fallback.css).toContain('.cont-0{padding:1rem;}')

    const secondDynamic = await uno.generate(['chain-1'], { preflights: false })
    expect(secondDynamic.css).toContain('.chain-1{margin:0.25rem;}')
    expect(secondDynamic.css).not.toContain('padding:0.5rem;')

    const firstDynamic = await uno.generate(['chain-2'], { preflights: false })
    expect(firstDynamic.css).toContain('.chain-2{padding:0.5rem;}')
  })

  it('preserves the expansion order of shortcut bodies', async () => {
    const uno = await createGenerator({
      presets: [presetWind3()],
      rules: [
        ['seq-a', { 'z-index': '1' }],
        ['seq-b', { color: 'red' }],
        ['seq-c', { margin: '1px' }],
      ],
    })
    uno.config.shortcuts.push(['seq-body', 'seq-a seq-b seq-c'])

    const { css } = await uno.generate(['seq-body'], { preflights: false })
    const selectorStart = css.indexOf('.seq-body{')
    const blockEnd = css.indexOf('}', selectorStart)
    const block = css.slice(selectorStart, blockEnd)
    expect(block.indexOf('z-index:1')).toBeGreaterThan(-1)
    expect(block.indexOf('z-index:1')).toBeLessThan(block.indexOf('color:red'))
    expect(block.indexOf('color:red')).toBeLessThan(block.indexOf('margin:1px'))
  })

  it('resolves all 2400 registered static short names', async () => {
    const scale = 2400
    const uno = await createUno()
    const names: string[] = []

    for (let i = 0; i < scale; i++) {
      const name = `uno-scale-${i}`
      names.push(name)
      uno.config.shortcuts.push([name, `p-[${i}px] text-[${10 + (i % 30)}px] m-[${i % 120}px]`])
    }

    const result = await uno.generate(names, { preflights: false })
    expect(result.matched.size).toBe(scale)
    for (const name of names)
      expect(result.css).toContain(`.${name}{`)
    expect(result.css).toContain('.uno-scale-2399{')
    expect(result.css).toContain('padding:2399px')
    expect(result.css).toContain('margin:119px')
  })
})
