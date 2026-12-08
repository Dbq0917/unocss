import type MagicString from 'magic-string'
import type { HighlightAnnotation } from '../types'
import { notNull } from '../utils'
import { escapeRegExp } from './escape'

const regexCache: Record<string, RegExp> = {}

export function splitVariantGroupBody(body: string) {
  const items: { index: number, value: string }[] = []
  let start = -1
  let depth = 0
  let quote = ''
  let escaped = false
  const push = (end: number) => {
    if (start >= 0)
      items.push({ index: start, value: body.slice(start, end) })
    start = -1
  }
  for (let i = 0; i < body.length; i++) {
    const char = body[i]
    if (quote) {
      if (escaped)
        escaped = false
      else if (char === '\\')
        escaped = true
      else if (char === quote)
        quote = ''
      continue
    }
    // Mirror bodyBracket: quoted values are only valid inside square brackets.
    if (depth > 0 && (char === '\'' || char === '"')) {
      if (start < 0)
        start = i
      quote = char
      continue
    }
    if (char === '[') {
      if (start < 0)
        start = i
      depth++
      continue
    }
    if (char === ']') {
      if (start < 0)
        start = i
      if (depth)
        depth--
      continue
    }
    if (/\s/.test(char) && depth === 0)
      push(i)
    else if (start < 0)
      start = i
  }
  push(body.length)
  return items
}

export function makeRegexClassGroup(separators = ['-', ':']) {
  const escaped = separators.map(s => escapeRegExp(s))
  const key = escaped.join('|')
  if (!regexCache[key]) {
    // The body accepts `@` and `*` because the container and children variants
    // are valid inside a group, not just as its prefix. A single unmatchable
    // character makes the whole group fail to match, so omitting them silently
    // left the group unexpanded.
    // Both the prefix and body must consume nested attribute brackets as a unit.
    // Stopping at the inner `]` leaves `[&[open]]:(...)` or `hover:([&[open]]:...)`
    // unexpanded, and the unmatched group can later produce malformed CSS.
    // Quoted body values can contain literal brackets, as in `content-['[']`.
    const nestedBracket = '\\[[^\\[\\]]*\\]'
    const quotedValue = `'(?:\\\\.|[^'\\\\])*'|"(?:\\\\.|[^"\\\\])*"`
    // The character class already accepts &, > and :; optional copies create exponentially many prefix parses.
    const prefixBracket = `\\[(?:[^\\s\\[\\]]|${nestedBracket})*\\]`
    const bodyBracket = `\\[(?:[^\\[\\]'"]|${quotedValue}|${nestedBracket})*\\]`
    regexCache[key] = new RegExp(`((?:[!@*<~\\w+:_-]|${prefixBracket})+?)(${key})\\(((?:[~!<>@*\\w\\s:/\\\\,%#.$?-]|${bodyBracket})+?)\\)(?!\\s*?=>)`, 'gm')
  }
  regexCache[key].lastIndex = 0
  return regexCache[key]
}

interface VariantGroup {
  length: number
  items: HighlightAnnotation[]
}

function isWhitespace(char: string) {
  const code = char.charCodeAt(0)
  return code === 32
    || (code >= 9 && code <= 13)
    || code === 0xA0
    || code === 0x1680
    || (code >= 0x2000 && code <= 0x200A)
    || code === 0x2028
    || code === 0x2029
    || code === 0x202F
    || code === 0x205F
    || code === 0x3000
    || code === 0xFEFF
}

function isLineTerminator(char: string) {
  const code = char.charCodeAt(0)
  return code === 10 || code === 13 || code === 0x2028 || code === 0x2029
}

function isWordChar(char: string) {
  const code = char.charCodeAt(0)
  return (code >= 48 && code <= 57)
    || (code >= 65 && code <= 90)
    || (code >= 97 && code <= 122)
    || code === 95
}

function isPrefixChar(char: string) {
  const code = char.charCodeAt(0)
  return isWordChar(char)
    || code === 33
    || code === 42
    || code === 60
    || code === 126
    || code === 43
    || code === 58
    || code === 45
    || code === 64
}

function isBodyChar(char: string) {
  const code = char.charCodeAt(0)
  return isWordChar(char)
    || isWhitespace(char)
    || code === 126
    || code === 33
    || code === 60
    || code === 62
    || code === 64
    || code === 42
    || code === 58
    || code === 47
    || code === 92
    || code === 44
    || code === 37
    || code === 35
    || code === 46
    || code === 36
    || code === 63
    || code === 45
}

function parsePrefixBracket(source: string, start: number) {
  const length = source.length
  let i = start + 1
  while (i < length) {
    const char = source[i]
    if (char === ']')
      return i + 1
    if (char === '[') {
      let end = i + 1
      while (end < length && source[end] !== '[' && source[end] !== ']')
        end++
      if (end >= length || source[end] !== ']')
        return -1
      i = end + 1
      continue
    }
    if (isWhitespace(char))
      return -1
    i++
  }
  return -1
}

function parseBodyBracket(source: string, start: number) {
  const length = source.length
  let i = start + 1
  while (i < length) {
    const char = source[i]
    if (char === ']')
      return i + 1
    if (char === '[') {
      let end = i + 1
      while (end < length && source[end] !== '[' && source[end] !== ']')
        end++
      if (end >= length || source[end] !== ']')
        return -1
      i = end + 1
      continue
    }
    if (char === '\'' || char === '"') {
      const quote = char
      let closed = false
      i++
      while (i < length) {
        const next = source[i]
        if (next === '\\') {
          if (i + 1 >= length || isLineTerminator(source[i + 1]))
            return -1
          i += 2
          continue
        }
        if (next === quote) {
          i++
          closed = true
          break
        }
        i++
      }
      if (!closed)
        return -1
      continue
    }
    i++
  }
  return -1
}

function findGroupBodyEnd(source: string, start: number) {
  const length = source.length
  let i = start
  let units = 0
  while (i < length) {
    const char = source[i]
    if (char === ')')
      return units ? i : -1
    if (isBodyChar(char)) {
      units++
      i++
      continue
    }
    if (char === '[') {
      const end = parseBodyBracket(source, i)
      if (end < 0)
        return -1
      units++
      i = end
      continue
    }
    return -1
  }
  return -1
}

function isArrowFollowedByEquals(source: string, start: number) {
  const length = source.length
  let i = start
  while (i < length && isWhitespace(source[i]))
    i++
  return source.charCodeAt(i) === 61 && source.charCodeAt(i + 1) === 62
}

interface VariantGroupMatch {
  start: number
  end: number
  pre: string
  sep: string
  preEnd: number
  body: string
  bodyStart: number
  bodyEnd: number
}

function computePrefixRunStarts(source: string) {
  const length = source.length
  const runStart = new Int32Array(length + 1).fill(-1)
  // Record the earliest valid prefix chain ending at each offset. This keeps
  // prefix matching linear even when a long run never reaches a group.
  for (let i = 0; i < length; i++) {
    const char = source[i]
    if (isPrefixChar(char)) {
      runStart[i + 1] = runStart[i] >= 0 ? runStart[i] : i
    }
    else if (char === '[') {
      const end = parsePrefixBracket(source, i)
      if (end < 0)
        continue
      const start = runStart[i] >= 0 ? runStart[i] : i
      if (runStart[end] < 0 || start < runStart[end])
        runStart[end] = start
    }
  }
  return runStart
}

function findVariantGroupAt(
  source: string,
  runStart: Int32Array,
  open: number,
  separators: string[],
): VariantGroupMatch | undefined {
  let best: VariantGroupMatch | undefined
  for (const separator of separators) {
    if (!separator)
      continue
    const preEnd = open - separator.length
    if (preEnd < 0 || !source.startsWith(separator, preEnd))
      continue
    const start = runStart[preEnd]
    if (start < 0)
      continue
    const bodyStart = open + 1
    const bodyEnd = findGroupBodyEnd(source, bodyStart)
    if (bodyEnd < 0 || isArrowFollowedByEquals(source, bodyEnd + 1))
      continue
    if (best && (best.start < start || (best.start === start && best.preEnd <= preEnd)))
      continue
    best = {
      start,
      end: bodyEnd + 1,
      pre: source.slice(start, preEnd),
      sep: separator,
      preEnd,
      body: source.slice(bodyStart, bodyEnd),
      bodyStart,
      bodyEnd,
    }
  }
  return best
}

function replaceVariantGroups(source: string, separators: string[]) {
  const runStart = computePrefixRunStarts(source)
  const candidates: VariantGroupMatch[] = []
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '(')
      continue
    const match = findVariantGroupAt(source, runStart, i, separators)
    if (match)
      candidates.push(match)
  }
  // `String#replace` with a global regex consumes the leftmost candidate first,
  // then the earliest separator within that prefix. Sorting by start and then
  // by the separator offset preserves that order without rescanning suffixes.
  candidates.sort((a, b) => a.start - b.start || a.preEnd - b.preEnd)

  const matches: VariantGroupMatch[] = []
  let lowerBound = 0
  for (const candidate of candidates) {
    if (candidate.start < lowerBound)
      continue
    matches.push(candidate)
    lowerBound = candidate.end
  }

  let expanded = ''
  let copied = 0
  for (const match of matches) {
    expanded += source.slice(copied, match.start)
    expanded += '$'.repeat(match.end - match.start)
    copied = match.end
  }

  if (!matches.length)
    return { content: source, matches }
  return { content: expanded + source.slice(copied), matches }
}

export function parseVariantGroup(str: string | MagicString, separators = ['-', ':'], depth = 5) {
  let hasChanged
  let content = str.toString()
  const prefixes = new Set<string>()
  const groupsByOffset = new Map<number, VariantGroup>()

  do {
    const result = replaceVariantGroups(content, separators)
    hasChanged = !!result.matches.length
    content = result.content
    for (const match of result.matches) {
      const { start: groupOffset, pre, sep, body, bodyStart } = match
      prefixes.add(pre + sep)
      const group: VariantGroup = { length: match.end - groupOffset, items: [] }
      groupsByOffset.set(groupOffset, group)

      // Whitespace inside quoted arbitrary values belongs to the utility, not the group.
      for (const itemMatch of splitVariantGroupBody(body)) {
        const itemOffset = bodyStart + itemMatch.index
        let innerItems = groupsByOffset.get(itemOffset)?.items
        if (innerItems) {
          // We won't need to look up this group from this offset again.
          // It gets added to the current group below.
          groupsByOffset.delete(itemOffset)
        }
        else {
          innerItems = [{
            offset: itemOffset,
            length: itemMatch.value.length,
            className: itemMatch.value,
          }]
        }
        for (const item of innerItems) {
          item.className = item.className === '~'
            ? (sep === ':' ? `${pre}${sep}~` : pre)
            : item.className.replace(/^(!?)(.*)/, `$1${pre}${sep}$2`)
          group.items.push(item)
        }
      }
    }
    depth -= 1
  } while (hasChanged && depth)

  let expanded: MagicString | string

  // `groupsByOffset` is keyed by offset but iterates in insertion order, and a
  // group is inserted in the pass that matched it. A group nested inside
  // another is matched first, so an outer group starting earlier in the string
  // is inserted later than a sibling that starts after it. Rebuilding the
  // string from that order interleaves the slices wrongly and leaves the
  // unexpanded source behind, so walk the groups in positional order instead.
  const groupsInOrder = [...groupsByOffset].sort(([a], [b]) => a - b)

  if (typeof str === 'string') {
    expanded = ''
    let prevOffset = 0
    for (const [offset, group] of groupsInOrder) {
      expanded += str.slice(prevOffset, offset)
      expanded += group.items.map(item => item.className).join(' ')
      prevOffset = offset + group.length
    }
    expanded += str.slice(prevOffset)
  }
  else {
    expanded = str
    for (const [offset, group] of groupsInOrder) {
      expanded.overwrite(
        offset,
        offset + group.length,
        group.items.map(item => item.className).join(' '),
      )
    }
  }

  return {
    prefixes: Array.from(prefixes),
    hasChanged,
    groupsByOffset,
    // Computed lazily because MagicString's toString does a lot of work
    get expanded() { return expanded.toString() },
  }
}

export function collapseVariantGroup(str: string, prefixes: string[]): string {
  const collection = new Map<string, string[]>()

  // A trie returns the longest matching prefix in O(part.length), equivalent
  // to scanning prefixes sorted by descending length.
  interface PrefixTrieNode {
    children: Map<string, PrefixTrieNode>
    prefix?: string
  }
  const root: PrefixTrieNode = { children: new Map() }
  for (const prefix of prefixes) {
    let node = root
    for (let i = 0; i < prefix.length; i++) {
      const char = prefix[i]
      let next = node.children.get(char)
      if (!next) {
        next = { children: new Map() }
        node.children.set(char, next)
      }
      node = next
    }
    node.prefix = prefix
  }
  const findPrefix = (part: string) => {
    let node = root
    let matched = node.prefix
    for (let i = 0; i < part.length; i++) {
      const next = node.children.get(part[i])
      if (!next)
        break
      node = next
      if (node.prefix !== undefined)
        matched = node.prefix
    }
    return matched
  }

  const parts = splitVariantGroupBody(str).map(item => item.value)
  // Preserve the boundary empty strings produced by the previous whitespace split.
  if (/^\s/.test(str))
    parts.unshift('')
  if (/\s$/.test(str))
    parts.push('')

  return parts
    .map((part) => {
      const prefix = findPrefix(part)
      if (!prefix)
        return part

      const body = part.slice(prefix.length)
      if (collection.has(prefix)) {
        collection.get(prefix)!.push(body)
        return null
      }
      else {
        const items = [body]
        collection.set(prefix, items)
        return {
          prefix,
          items,
        }
      }
    })
    .filter(notNull)
    .map((i) => {
      if (typeof i === 'string')
        return i
      return `${i.prefix}(${i.items.join(' ')})`
    })
    .join(' ')
}

export function expandVariantGroup(str: string, separators?: string[], depth?: number): string
export function expandVariantGroup(str: MagicString, separators?: string[], depth?: number): MagicString
export function expandVariantGroup(str: string | MagicString, separators = ['-', ':'], depth = 5) {
  const res = parseVariantGroup(str, separators, depth)
  return typeof str === 'string'
    ? res.expanded
    : str
}
