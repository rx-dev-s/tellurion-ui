import { describe, expect, it } from 'vitest'
import { resolveRunId } from '@/utils/exploreRunLink'

/**
 * 深链判据的机械腿（UI-REDESIGN-RESEARCH-EXPLORE）。
 *
 * 破坏验证锚点：把优先级反过来（storage 压过 query）⇒「深链压过上次」用例红。
 */
describe('resolveRunId · ?run= 深链与上次运行的回退', () => {
  it('有深链时用深链', () => {
    expect(resolveRunId('run-abc', 'run-old')).toBe('run-abc')
  })

  it('没有深链时回退到上次运行', () => {
    expect(resolveRunId(undefined, 'run-old')).toBe('run-old')
    expect(resolveRunId('', 'run-old')).toBe('run-old')
  })

  it('两边都没有时给空串（页面不自动加载任何 run）', () => {
    expect(resolveRunId(undefined, null)).toBe('')
    expect(resolveRunId('   ', '  ')).toBe('')
  })

  it('query 里的数组（?run=a&run=b）不猜，按没有处理', () => {
    expect(resolveRunId(['a', 'b'], 'run-old')).toBe('run-old')
  })

  it('深链压过上次运行 —— 分享链接必须打开被分享的那一条', () => {
    expect(resolveRunId('shared-run', 'my-last-run')).toBe('shared-run')
  })
})
