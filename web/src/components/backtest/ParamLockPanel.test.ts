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

// ── 单源腿：部署把 backtest.slippage_rate 改过之后，面板的展示与告警必须
//    跟随 core 读到的引擎口径（caliber），不能拿 UI 里的契约常量当第二真相源。
//    否则界面上会出现「草稿 0.002 ≠ 引擎实际生效值 0.001」这种**纯属虚构**的
//    drift 预告（实际跑起来是 0.002 对 0.002，根本不会拒）。
const DEPLOYED_CALIBER = { slippage_rate: 0.002, commission_rate: 0.0005 }

async function mountWithCaliber(caliber: { slippage_rate: number; commission_rate: number }) {
  const wrapper = mount(ParamLockPanel, { props: { caliber } })
  await flushPromises()
  return wrapper
}

function inputNumber(wrapper: ReturnType<typeof mount>, testid: string): number {
  const el = wrapper.find(`[data-testid="${testid}"] input`).element as HTMLInputElement
  return Number(el.value)
}

describe('ParamLockPanel.vue（成本口径单源：跟随引擎 caliber）', () => {
  it('成本输入显示引擎口径，且不谎报 drift', async () => {
    const wrapper = await mountWithCaliber(DEPLOYED_CALIBER)
    expect(inputNumber(wrapper, 'lock-slippage')).toBeCloseTo(0.002, 9)
    expect(inputNumber(wrapper, 'lock-commission')).toBeCloseTo(0.0005, 9)
    expect(wrapper.find('.lock-warn').exists()).toBe(false)
  })

  it('已保存档案与引擎口径不一致 ⇒ 告警点名引擎实际值（不是 UI 常量）', async () => {
    useParamLock().save({ fill_timing: 'next_open', slippage_rate: 0.0001, commission_rate: 0.0003 })
    const wrapper = await mountWithCaliber(DEPLOYED_CALIBER)

    const slip = wrapper.find('[data-testid="lock-slippage-warning-saved"]')
    expect(slip.exists()).toBe(true)
    expect(slip.text()).toContain('0.002')
    expect(slip.text()).toContain('0.0001')

    const comm = wrapper.find('[data-testid="lock-commission-warning-saved"]')
    expect(comm.exists()).toBe(true)
    expect(comm.text()).toContain('0.0005')
  })

  it('已保存档案与引擎口径一致 ⇒ 不出现 drift 告警', async () => {
    useParamLock().save({
      fill_timing: 'next_open',
      slippage_rate: DEPLOYED_CALIBER.slippage_rate,
      commission_rate: DEPLOYED_CALIBER.commission_rate,
    })
    const wrapper = await mountWithCaliber(DEPLOYED_CALIBER)
    expect(wrapper.find('.lock-warn').exists()).toBe(false)
  })
})
