import { createGenerator, escapeSelector } from '@unocss/core'
import presetWind4 from '@unocss/preset-wind4'
import { describe, expect, it } from 'vitest'

const supports = '@supports (animation-timeline: var(--un))'

async function generate(candidates: string | string[]) {
  const uno = await createGenerator({ presets: [presetWind4({ preflights: { reset: false } })] })
  const tokens = Array.isArray(candidates) ? candidates : [candidates]
  const { css } = await uno.generate(tokens, { preflights: false })
  return css
}

// The generator inserts newlines after at-rule opening braces; assertions only
// care about the structural order and declarations.
function compact(css: string) {
  return css.replace(/\s+/g, ' ')
}

describe('preset-wind4 scroll-driven animations', () => {
  it.each([
    ['scroll-timeline-name-[--reveal]', 'scroll-timeline-name:--reveal'],
    ['scroll-timeline-axis-block', 'scroll-timeline-axis:block'],
    ['scroll-timeline-axis-y', 'scroll-timeline-axis:y'],
    ['scroll-timeline-[--reveal]', 'scroll-timeline:--reveal'],
    ['scroll-timeline-[--reveal_y]', 'scroll-timeline:--reveal y'],
    ['scroll-timeline-reveal-y', 'scroll-timeline:--reveal y'],
    ['scroll-timeline-reveal', 'scroll-timeline:--reveal'],
    ['scroll-timeline-y', 'scroll-timeline-axis:y'],
    ['view-timeline-name-[--card]', 'view-timeline-name:--card'],
    ['view-timeline-axis-y', 'view-timeline-axis:y'],
    ['view-timeline-[--card]', 'view-timeline:--card'],
    ['view-timeline-[--card_inline]', 'view-timeline:--card inline'],
    ['view-timeline-x', 'view-timeline-axis:x'],
    ['timeline-scope-[--reveal]', 'timeline-scope:--reveal'],
    ['animation-timeline-view', 'animation-timeline:view()'],
    ['animation-timeline-scroll', 'animation-timeline:scroll()'],
    ['animation-timeline-[view(block)]', 'animation-timeline:view(block)'],
    ['animation-timeline-[scroll(nearest_x)]', 'animation-timeline:scroll(nearest x)'],
    ['animation-timeline-[--reveal]', 'animation-timeline:var(--reveal)'],
    ['animation-timeline---reveal', 'animation-timeline:--reveal'],
    ['animation-timeline-auto', 'animation-timeline:auto'],
    ['animation-timeline-none', 'animation-timeline:none'],
    ['animation-range-cover', 'animation-range:cover 0% cover 100%'],
    ['animation-range-entry-25', 'animation-range:entry 0% entry 25%'],
    ['animation-range-exit', 'animation-range:exit 0% exit 100%'],
    ['animation-range-exit-crossing', 'animation-range:exit-crossing 0% exit-crossing 100%'],
    ['animation-range-[entry_0%_cover_45%]', 'animation-range:entry 0% cover 45%'],
    ['animation-range-inherit', 'animation-range:inherit'],
    ['scroll-timeline-name-inherit', 'scroll-timeline-name:inherit'],
    ['view-timeline-name-initial', 'view-timeline-name:initial'],
    ['timeline-scope-none', 'timeline-scope:none'],
    ['animation-range-cover-[10px]', 'animation-range:cover 0% cover 10px'],
    ['animation-range-entry--5', 'animation-range:entry 0% entry -5%'],
    ['animation-timeline-[var(--my-tl)]', 'animation-timeline:var(--my-tl)'],
    ['animation-range-[var(--r)]', 'animation-range:var(--r)'],
  ])('emits gated declaration for %s', async (token, declaration) => {
    const css = await generate(token)
    expect(compact(css)).toContain(`${supports}{ .${escapeSelector(token)}{${declaration};} }`)
  })

  it('keeps dashed timeline names as bare identifiers instead of var()', async () => {
    const css = await generate(['scroll-timeline-name-[--my-timeline]', 'timeline-scope-[--my-timeline]'])
    expect(css).toContain('scroll-timeline-name:--my-timeline;')
    expect(css).toContain('timeline-scope:--my-timeline;')
    expect(css).not.toContain('var(--my-timeline)')
  })

  it('wraps the supports query outside stacked media queries', async () => {
    const css = await generate('md:scroll-timeline-[--reveal]')
    expect(compact(css)).toContain(`${supports}{@media (min-width: 48rem){`)
    expect(compact(css)).toContain('.md\\:scroll-timeline-\\[--reveal\\]{scroll-timeline:--reveal;}')
  })

  it('stacks with dark, hover, motion-safe, and explicit supports variants', async () => {
    const css = await generate([
      'dark:view-timeline-y',
      'hover:animation-timeline-view',
      'motion-safe:view-timeline-[--card]',
      'supports-[display:grid]:timeline-scope-[--reveal]',
      'dark:md:animation-range-cover',
    ])
    const out = compact(css)
    expect(out).toContain(`.dark .dark\\:view-timeline-y{view-timeline-axis:y;}`)
    expect(out).toContain(`.hover\\:animation-timeline-view:hover{animation-timeline:view();}`)
    expect(out).toContain(`${supports}{@media (prefers-reduced-motion: no-preference){`)
    expect(out).toContain(`${supports}{@supports (display:grid){`)
    expect(out).toContain(`${supports}{@media (min-width: 48rem){ .dark .dark\\:md\\:animation-range-cover{`)
    // every generated rule lives behind the feature gate
    expect(out.startsWith('/* layer: default */ @supports ')).toBe(true)
  })

  it('deduplicates utilities sharing the same supports gate into one block', async () => {
    const css = await generate(['animation-range-cover', 'animation-timeline-view'])
    expect(css.match(new RegExp(supports.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))).toHaveLength(1)
  })

  it('rejects malformed values instead of emitting invalid declarations', async () => {
    const css = await generate([
      'scroll-timeline-name-reveal',
      'view-timeline-[y]',
      'animation-range-cover-cover',
      'timeline-scope-[10px]',
    ])
    expect(css).not.toContain('scroll-timeline-name')
    expect(css).not.toContain('view-timeline:y')
    expect(css).not.toContain('animation-range')
    expect(css).not.toContain('timeline-scope')
  })

  it('does not change output of unrelated existing utilities', async () => {
    const css = await generate(['scroll-auto', 'scroll-smooth', 'snap-start', 'animate-spin', 'view-transition-hero'])
    expect(css).not.toContain(supports)
    expect(css).toContain('.scroll-auto{scroll-behavior:auto;}')
    expect(css).toContain('.animate-spin{')
  })

  it('coexists with view-transition utilities without a feature gate', async () => {
    const css = await generate(['view-transition-hero', 'view-timeline-[--hero]'])
    expect(css).toContain('.view-transition-hero{view-transition-name:hero;}')
    expect(compact(css)).toContain(`${supports}{ .view-timeline-\\[--hero\\]{view-timeline:--hero;}`)
  })

  it('supports the important modifier and preset prefix behind the same gate', async () => {
    const important = await generate('!animation-timeline-view')
    expect(important).toContain('animation-timeline:view() !important;')

    const uno = await createGenerator({ presets: [presetWind4({ prefix: 'un-', preflights: { reset: false } })] })
    const prefixed = await uno.generate('un-animation-timeline-view', { preflights: false }).then(r => r.css)
    expect(prefixed).toContain('.un-animation-timeline-view{animation-timeline:view();}')
    expect(prefixed).toContain(supports)
  })
})
