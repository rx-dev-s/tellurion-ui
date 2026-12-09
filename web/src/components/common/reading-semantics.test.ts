import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ReadingValue from './ReadingValue.vue'
import StatusBadge from './StatusBadge.vue'
import NotEvaluated from './NotEvaluated.vue'
import { readingState } from '@/utils/format'

/**
 * 读数语义与三值的机械腿（UI-REDESIGN-READING-SEMANTICS）。
 *
 * 每态一条用例，破坏验证的锚点写在断言旁边：
 *  - 把 `null` 当 `0` ⇒ 「未读取」用例红；
 *  - 把 `not_evaluated` 画成 pass ⇒ NotEvaluated / 闸门链用例红。
 */

describe('readingState · 四态判据只有一处实现', () => {
  it('数字是读数', () => {
    expect(readingState(12.5)).toBe('value')
  })

  it('0 是读数，不是缺失', () => {
    expect(readingState(0)).toBe('value')
  })

  it('null / undefined / 空串 / 非数串都是未读取', () => {
    expect(readingState(null)).toBe('missing')
    expect(readingState(undefined)).toBe('missing')
    expect(readingState('   ')).toBe('missing')
    expect(readingState('n/a')).toBe('missing')
  })

  it('响应级不可判定优先于值本身', () => {
    expect(readingState(null, { undetermined: true })).toBe('undetermined')
    expect(readingState(0, { undetermined: true })).toBe('undetermined')
  })
})

describe('ReadingValue · 渲染四态', () => {
  it('读数为 0 时显示 0（不是「未读取」）', () => {
    const w = mount(ReadingValue, { props: { value: 0 } })
    expect(w.text()).toBe('0')
    expect(w.attributes('data-state')).toBe('value')
  })

  it('按 format 格式化读数', () => {
    expect(mount(ReadingValue, { props: { value: 0.1234, format: 'percent' } }).text()).toBe('+12.34%')
    expect(mount(ReadingValue, { props: { value: 1234.5, format: 'number', decimals: 1 } }).text()).toBe(
      '1,234.5',
    )
  })

  it('null 显示「未读取」，不补 0', () => {
    const w = mount(ReadingValue, { props: { value: null } })
    expect(w.text()).toBe('未读取')
    expect(w.attributes('data-state')).toBe('missing')
  })

  it('不可判定与未读取分开说', () => {
    const w = mount(ReadingValue, { props: { value: null, undetermined: true, reason: '服务 503' } })
    expect(w.text()).toBe('不可判定')
    expect(w.attributes('title')).toBe('服务 503')
  })

  it('缺键（undefined）同样是未读取', () => {
    expect(mount(ReadingValue, { props: {} }).text()).toBe('未读取')
  })
})

describe('StatusBadge · 回测三值', () => {
  it('completed 显示已完成', () => {
    const w = mount(StatusBadge, { props: { status: 'completed' } })
    expect(w.text()).toBe('已完成')
    expect(w.attributes('data-tone')).toBe('success')
  })

  it('invalid 是警示，不是失败', () => {
    const w = mount(StatusBadge, { props: { status: 'invalid' } })
    expect(w.text()).toBe('无效运行')
    expect(w.attributes('data-tone')).toBe('warning')
  })

  it('failed 是失败', () => {
    const w = mount(StatusBadge, { props: { status: 'failed' } })
    expect(w.text()).toBe('失败')
    expect(w.attributes('data-tone')).toBe('error')
  })

  it('不认识的状态显示未知状态，不沉默', () => {
    expect(mount(StatusBadge, { props: { status: 'cancelled' } }).text()).toBe('未知状态')
  })

  it('默认插槽追加文字（ID 不断行）', () => {
    const w = mount(StatusBadge, {
      props: { status: 'completed' },
      // 函数式插槽：字符串插槽会被编译器收紧空白，测不到「前导空格仍在」
      slots: { default: () => ' · ID: r1' },
    })
    expect(w.text()).toBe('已完成 · ID: r1')
  })
})

describe('NotEvaluated · 未评估独立一档', () => {
  it('显示「未评估」，不是「通过」也不是「失败」', () => {
    const w = mount(NotEvaluated)
    expect(w.text()).toBe('未评估')
    expect(w.text()).not.toContain('通过')
  })

  it('可带原因（为什么不适用）', () => {
    const w = mount(NotEvaluated, { props: { reason: '无触发源' } })
    expect(w.text()).toContain('无触发源')
  })
})
