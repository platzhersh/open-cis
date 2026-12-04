import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import DemoCredentialRow from './DemoCredentialRow.vue'

describe('DemoCredentialRow', () => {
  const writeText = vi.fn().mockResolvedValue(undefined)

  beforeEach(() => {
    writeText.mockClear()
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    // @vueuse/core only uses the async Clipboard API when the Permissions API reports
    // clipboard access as granted/prompt; happy-dom has no Permissions API.
    Object.defineProperty(navigator, 'permissions', {
      value: {
        query: vi.fn().mockResolvedValue(Object.assign(new window.EventTarget(), { state: 'granted' })),
      },
      configurable: true,
    })
  })

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
    Reflect.deleteProperty(navigator, 'permissions')
  })

  // Awaits the async permission lookup that useClipboard starts on mount
  const mountRow = async () => {
    const wrapper = mount(DemoCredentialRow, {
      props: { label: 'Admin', email: 'admin@open-cis.local', password: 'secret' },
    })
    await flushPromises()
    return wrapper
  }

  it('shows the label, email and password', async () => {
    const wrapper = await mountRow()
    expect(wrapper.text()).toContain('Admin')
    expect(wrapper.text()).toContain('admin@open-cis.local')
    expect(wrapper.text()).toContain('secret')
  })

  it('has accessible labels on both copy buttons', async () => {
    const wrapper = await mountRow()
    expect(wrapper.find('[aria-label="Copy Admin email"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Copy Admin password"]').exists()).toBe(true)
  })

  it('copies the email and flips only that button to "Copied"', async () => {
    const wrapper = await mountRow()
    await wrapper.get('[aria-label="Copy Admin email"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('admin@open-cis.local')
    expect(wrapper.get('[aria-label="Copy Admin email"]').text()).toBe('Copied')
    expect(wrapper.get('[aria-label="Copy Admin password"]').text()).toBe('Copy')
  })

  it('copies the password and flips only that button to "Copied"', async () => {
    const wrapper = await mountRow()
    await wrapper.get('[aria-label="Copy Admin password"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('secret')
    expect(wrapper.get('[aria-label="Copy Admin password"]').text()).toBe('Copied')
    expect(wrapper.get('[aria-label="Copy Admin email"]').text()).toBe('Copy')
  })
})
