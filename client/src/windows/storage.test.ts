import { expect, it } from 'vitest'
import { snapshot, unpack } from './storage'
import type { DesktopWindow } from './layout'

const first: DesktopWindow = { id:'notes', x:42, y:10, w:450, h:321, minimized:false, maximized:true }
const second: DesktopWindow = { ...first, id:'timer', maximized:false, minimized:true }
it('keeps local maximize state, stack order and version across shared records', () => {
  const data = snapshot([first,second], 4, '#ffffff', false)
  expect(data.record.camera).toBe('off')
  expect(data.record.gestures.enabled).toBe(false)
  data.record.windows.reverse()
  expect(unpack(data)).toEqual({ version:4, windows:[first,second] })
})
it('rejects malformed records and filters unknown apps', () => {
  const data = snapshot([first], 1, '#fedcba', true)
  expect(unpack({record:{...data.record, unsafe:true}})).toBeUndefined()
  data.record.windows[0].appId = 'external'
  expect(unpack(data)?.windows).toEqual([])
})
