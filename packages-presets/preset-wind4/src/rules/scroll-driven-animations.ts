import type { Rule, RuleContext } from '@unocss/core'
import type { Theme } from '../theme'
import { symbols } from '@unocss/core'
import { globalKeywords, h } from '../utils'

// Every scroll-driven animation utility is feature-gated. Browsers without
// support (and older engines that discard an entire declaration block on an
// unknown property) ignore these rules instead of breaking rendering.
// The literal is shared so utilities with the same parents are deduplicated
// into a single `@supports` block.
export const scrollDrivenAnimationsSupports = '@supports (animation-timeline: var(--un))'

const axisMap: Record<string, string> = {
  x: 'x',
  y: 'y',
  block: 'block',
  inline: 'inline',
}

const timelineNameRE = /^--[\w-]+$/

type Ctx = RuleContext<Theme>

// Timeline names are bare dashed identifiers (`--reveal`). They must not be
// passed through the generic bracket handler, whose custom-property handling
// rewrites them to `var(--reveal)`.
function unwrapBrackets(input: string, theme: Theme): string | undefined {
  if (input.startsWith('[') && input.endsWith(']'))
    return input.slice(1, -1).replace(/_/g, ' ')
  return h.bracket(input, theme)
}

function parseTimelineName(input: string, theme: Theme): string | undefined {
  const value = unwrapBrackets(input, theme)
  if (value && timelineNameRE.test(value))
    return value
}

// Name-bearing properties accept `none` and the CSS-wide keywords in addition
// to a bare dashed identifier.
function parseTimelineNameOrKeyword(input: string, theme: Theme): string | undefined {
  if (input === 'none' || globalKeywords.includes(input))
    return input
  return parseTimelineName(input, theme)
}

function parseAxis(input: string, theme: Theme): string | undefined {
  return axisMap[input] ?? h.bracket.cssvar.global(input, theme)
}

// The `scroll-timeline` / `view-timeline` shorthands require a name; an axis
// alone is not a valid shorthand value. Named forms are `[-name]`,
// `[-name_axis]`, `name-axis` and bare `name`.
function parseNamedTimeline(body: string, ctx: Ctx): string | undefined {
  // Longhand `*-name-*` / `*-axis-*` rules own these tokens.
  if (body === 'name' || body === 'axis' || body.startsWith('name-') || body.startsWith('axis-'))
    return

  if (body.startsWith('[')) {
    const value = unwrapBrackets(body, ctx.theme)
    if (value == null)
      return
    const parts = value.split(/\s+/)
    if (parts.length === 1)
      return timelineNameRE.test(parts[0]!) ? parts[0] : undefined
    if (parts.length === 2 && timelineNameRE.test(parts[0]!))
      return parts.join(' ')
    return
  }

  // An axis keyword alone is not a valid shorthand value; the shorthand
  // rules map it to the axis longhand before calling this parser.
  if (Object.hasOwn(axisMap, body))
    return

  for (const axis of Object.keys(axisMap)) {
    if (body.endsWith(`-${axis}`)) {
      const name = parseTimelineName(`[--${body.slice(0, -axis.length - 1)}]`, ctx.theme)
      if (name)
        return `${name} ${axis}`
    }
  }
  return parseTimelineName(`[--${body}]`, ctx.theme)
}

// Longest phases first so `exit-crossing` is not swallowed by `exit`.
const rangePhases = ['entry-crossing', 'exit-crossing', 'cover', 'contain', 'entry', 'exit']

function parseRange(body: string, theme: Theme): string | undefined {
  if (globalKeywords.includes(body))
    return body

  for (const phase of rangePhases) {
    if (body === phase)
      return `${phase} 0% ${phase} 100%`
    if (body.startsWith(`${phase}-`)) {
      const offset = h.bracket.percent.cssvar(body.slice(phase.length + 1), theme)
      if (offset != null)
        return `${phase} 0% ${phase} ${offset}`
      return
    }
  }

  return h.bracket.cssvar.global(body, theme)
}

function supportsRule(property: string, value: string) {
  return {
    [symbols.parent]: scrollDrivenAnimationsSupports,
    [property]: value,
  }
}

export const scrollDrivenAnimations: Rule<Theme>[] = [
  // scroll-timeline-name: --reveal
  [/^scroll-timeline-name-(.+)$/, ([, body], ctx) => {
    const name = parseTimelineNameOrKeyword(body, ctx.theme)
    if (name)
      return supportsRule('scroll-timeline-name', name)
  }, { autocomplete: 'scroll-timeline-name-[--<timelineName>]' }],

  // scroll-timeline-axis: y | block | ...
  [/^scroll-timeline-axis-(.+)$/, ([, body], { theme }) => {
    const axis = parseAxis(body, theme)
    if (axis)
      return supportsRule('scroll-timeline-axis', axis)
  }, { autocomplete: 'scroll-timeline-axis-<timelineAxis>' }],

  // view-timeline-name: --reveal
  [/^view-timeline-name-(.+)$/, ([, body], ctx) => {
    const name = parseTimelineNameOrKeyword(body, ctx.theme)
    if (name)
      return supportsRule('view-timeline-name', name)
  }, { autocomplete: 'view-timeline-name-[--<timelineName>]' }],

  // view-timeline-axis: y | block | ...
  [/^view-timeline-axis-(.+)$/, ([, body], { theme }) => {
    const axis = parseAxis(body, theme)
    if (axis)
      return supportsRule('view-timeline-axis', axis)
  }, { autocomplete: 'view-timeline-axis-<timelineAxis>' }],

  // view-timeline: --reveal y
  // view-timeline-[--reveal] / view-timeline-[--reveal_y] / view-timeline-reveal-y
  [/^view-timeline-(.+)$/, ([, body], ctx) => {
    // `view-timeline-y` is an axis-only spelling; an axis is only valid on
    // the axis longhand, so emit that property instead of an invalid shorthand.
    if (Object.hasOwn(axisMap, body))
      return supportsRule('view-timeline-axis', axisMap[body]!)
    const value = parseNamedTimeline(body, ctx)
    if (value != null)
      return supportsRule('view-timeline', value)
  }, {
    autocomplete: [
      'view-timeline-[--<timelineName>]',
      'view-timeline-[--<timelineName>_<timelineAxis>]',
      'view-timeline-<timelineName>-<timelineAxis>',
    ],
  }],

  // scroll-timeline: --reveal y
  // scroll-timeline-[--reveal] / scroll-timeline-[--reveal_y] / scroll-timeline-reveal-y
  [/^scroll-timeline-(.+)$/, ([, body], ctx) => {
    if (Object.hasOwn(axisMap, body))
      return supportsRule('scroll-timeline-axis', axisMap[body]!)
    const value = parseNamedTimeline(body, ctx)
    if (value != null)
      return supportsRule('scroll-timeline', value)
  }, {
    autocomplete: [
      'scroll-timeline-[--<timelineName>]',
      'scroll-timeline-[--<timelineName>_<timelineAxis>]',
      'scroll-timeline-<timelineName>-<timelineAxis>',
    ],
  }],

  // timeline-scope: --reveal
  [/^timeline-scope-(.+)$/, ([, body], ctx) => {
    const name = parseTimelineNameOrKeyword(body, ctx.theme)
    if (name)
      return supportsRule('timeline-scope', name)
  }, { autocomplete: 'timeline-scope-[--<timelineName>]' }],

  // animation-timeline: view() | scroll() | --reveal | auto | none
  ['animation-timeline-view', supportsRule('animation-timeline', 'view()')],
  ['animation-timeline-scroll', supportsRule('animation-timeline', 'scroll()')],
  [/^animation-timeline-(.+)$/, ([, body], { theme }) => {
    let value: string | undefined
    if (timelineNameRE.test(body) || body === 'auto' || body === 'none' || /^(?:view|scroll)\(.*\)$/.test(body))
      value = body
    else
      value = h.bracket.cssvar.global(body, theme)
    if (value != null)
      return supportsRule('animation-timeline', value)
  }, {
    autocomplete: [
      'animation-timeline-(view|scroll)',
      'animation-timeline-[view(<timelineAxis>)]',
      'animation-timeline-[scroll(<timelineScroller> <timelineAxis>)]',
      'animation-timeline-[--<timelineName>]',
    ],
  }],

  // animation-range: cover 0% cover 100% | entry-25 | arbitrary
  [/^animation-range-(.+)$/, ([, body], ctx) => {
    const value = parseRange(body, ctx.theme)
    if (value != null)
      return supportsRule('animation-range', value)
  }, {
    autocomplete: [
      'animation-range-<timelineRange>',
      'animation-range-(cover|contain|entry|exit)-<percent>',
      'animation-range-[<timelineRange>_<percent>]',
    ],
  }],
]
