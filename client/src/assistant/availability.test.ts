import { afterEach, describe, expect, it, vi } from 'vitest'
import { askLocal, canUseAssistant } from './availability'

afterEach(() => vi.unstubAllGlobals())

describe('local assistant', () => {
  it.each(['downloadable', 'downloading', 'unavailable'])('never starts a %s model', async status => {
    const create = vi.fn()
    vi.stubGlobal('LanguageModel', { availability: async () => status, create })
    expect(await canUseAssistant()).toBe(false)
    await expect(askLocal('Test', undefined, [], new AbortController().signal)).rejects.toMatchObject({
      name: 'NotSupportedError',
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('checks image support independently and handles a blocked availability check', async () => {
    const availability = vi.fn().mockResolvedValueOnce('available').mockRejectedValueOnce(new Error())
    vi.stubGlobal('LanguageModel', { availability })
    expect(await canUseAssistant()).toBe(true)
    expect(await canUseAssistant(true)).toBe(false)
    expect(availability.mock.calls[1]?.[0].expectedInputs).toContainEqual({ type: 'image' })
  })

  it('keeps only the current image in the request and releases the session', async () => {
    const session = { prompt: vi.fn().mockResolvedValue('Test response'), destroy: vi.fn() }
    const create = vi.fn().mockResolvedValue(session)
    const availability = vi.fn().mockResolvedValue('available')
    vi.stubGlobal('LanguageModel', { availability, create })
    const image = new Blob(['test'])
    const { signal } = new AbortController()
    await expect(askLocal('Describe', image, [], signal)).resolves.toBe('Test response')
    expect(create).toHaveBeenCalledWith(expect.objectContaining(availability.mock.calls[0]?.[0]))
    expect(session.prompt).toHaveBeenCalledWith([{ role: 'user', content: [
      { type: 'text', value: 'Describe' }, { type: 'image', value: image },
    ] }], { signal })
    expect(session.destroy).toHaveBeenCalledOnce()
  })

  it('does not prompt if a request was cancelled during setup', async () => {
    const controller = new AbortController()
    const session = { prompt: vi.fn(), destroy: vi.fn() }
    vi.stubGlobal('LanguageModel', {
      availability: async () => 'available',
      create: async () => { controller.abort(); return session },
    })
    await expect(askLocal('Test', undefined, [], controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(session.prompt).not.toHaveBeenCalled()
    expect(session.destroy).toHaveBeenCalledOnce()
  })
})
