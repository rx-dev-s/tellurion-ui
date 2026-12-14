// ParamLockPanel.test.ts —— A（成本口径单源）后的契约：
//   - 滑点/佣金恒为引擎常量、**只读**；用户只能选成交口径 fill_timing；
//   - 未选成交口径就保存 ⇒ 点名缺 fill_timing，且不写档案（不制造「已锁定」假象）；
//   - 选好后保存 ⇒ 显示已锁定，成本取引擎常量（0.001 / 0.0003）。
//
// 破坏腿：把 save() 里的 missingLockKeys 校验删掉（未选口径也能保存）⇒ 红。

import { describe, it, expect, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { NSelect } from 'naive-ui'
import ParamLockPanel from './ParamLockPanel.vue'
import { useParamLock } from '@/composables/useParamLock'
import {
  LOCK_STORAGE_KEY,
  loadLockProfile,
  ENGINE_DEFAULT_SLIPPAGE_RATE,
  ENGINE_DEFAULT_COMMISSION_RATE,
} from '@/utils/paramLock'

beforeEach(() => {
  localStorage.clear()
  useParamLock().clear()
})

async function pickFill(wrapper: ReturnType<typeof mount>, v = 'next_open') {
  wrapper.findComponent(NSelect).vm.$emit('update:value', v)
  await flushPromises()
}

describe('ParamLockPanel.vue（A：成本口径只读、单源）', () => {
  it('未选成交口径就保存 ⇒ 点名缺 fill_timing，且不写档案', async () => {
    const wrapper = mount(ParamLockPanel)
    await flushPromises()

    await wrapper.find('[data-testid="lock-save"]').trigger('click')
    await flushPromises()

    const missing = wrapper.find('[data-testid="lock-missing"]')
    expect(missing.exists()).toBe(true)
    expect(missing.text()).toContain('fill_timing')
    expect(localStorage.getItem(LOCK_STORAGE_KEY)).toBeNull()
    expect(wrapper.find('[data-testid="lock-tag"]').exists()).toBe(false)
  })

  it('滑点/佣金输入只读且取引擎常量', async () => {
    const wrapper = mount(ParamLockPanel)
    await flushPromises()
    const slip = wrapper.find('[data-testid="lock-slippage"] input')
    const comm = wrapper.find('[data-testid="lock-commission"] input')
    expect(slip.attributes('disabled')).toBeDefined()
    expect(comm.attributes('disabled')).toBeDefined()
    expect(Number((slip.element as HTMLInputElement).value)).toBeCloseTo(ENGINE_DEFAULT_SLIPPAGE_RATE, 9)
    expect(Number((comm.element as HTMLInputElement).value)).toBeCloseTo(ENGINE_DEFAULT_COMMISSION_RATE, 9)
  })

  it('选成交口径保存 ⇒ 已锁定，成本=引擎常量', async () => {
    const wrapper = mount(ParamLockPanel)
    await flushPromises()
    await pickFill(wrapper)
    await wrapper.find('[data-testid="lock-save"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="lock-tag"]').text()).toBe('已锁定')
    const values = wrapper.find('[data-testid="lock-values"]').text()
    expect(values).toContain('next_open')
    expect(values).toContain('0.001')
    expect(values).toContain('0.0003')
    expect(wrapper.find('[data-testid="lock-saved-at"]').text()).toContain('口径档案保存于')
    expect(loadLockProfile()?.params).toEqual({
      fill_timing: 'next_open',
      slippage_rate: ENGINE_DEFAULT_SLIPPAGE_RATE,
      commission_rate: ENGINE_DEFAULT_COMMISSION_RATE,
    })
  })

  it('清除锁定 ⇒ 回到未锁定编辑器', async () => {
    const wrapper = mount(ParamLockPanel)
    await flushPromises()
    await pickFill(wrapper)
    await wrapper.find('[data-testid="lock-save"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-testid="lock-clear"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="lock-tag"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="lock-save"]').exists()).toBe(true)
    expect(loadLockProfile()).toBeNull()
  })
})
