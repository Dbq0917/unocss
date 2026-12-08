import { globalKeywords } from './utils'

export const shorthands = {
  position: [
    'relative',
    'absolute',
    'fixed',
    'sticky',
    'static',
  ],
  globalKeyword: globalKeywords,
  timelineAxis: '(x|y|block|inline)',
  timelineName: '[\\w-]+',
  timelineScroller: '(root|nearest|self)',
  timelineRange: '(cover|contain|entry|exit|entry-crossing|exit-crossing)',
}
