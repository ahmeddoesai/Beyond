import { expect, it } from 'vitest'
import { calculate, flow, formulaTool, projectFromAnswer, readProjects, validateProject } from './content'

it('constructs a diagram from ordered input and preserves its links', () => {
  const diagram = flow('Launch', 'Plan\n\nReview\nLaunch')
  expect(diagram.data).toMatchObject({edges:[{from:'n0',to:'n1'},{from:'n1',to:'n2'}]})
  expect(readProjects(JSON.stringify([diagram]))).toEqual([diagram])
  expect(() => flow('One', 'Single step')).toThrow()
})

it('accepts a bounded structured answer but rejects unrecognized fields and bad links', () => {
  const { title, data } = flow('Stages','One\nTwo')
  const answer = JSON.stringify({ title, data })
  expect(projectFromAnswer('diagram',answer)).toMatchObject({kind:'diagram',title,data})
  expect(() => projectFromAnswer('diagram', JSON.stringify({ title, data, html:'unsafe' }))).toThrow()
  expect(() => projectFromAnswer('diagram', answer.replace('"to":"n1"', '"to":"absent"'))).toThrow()
  expect(() => projectFromAnswer('mini_app',answer)).toThrow()
})

it('uses only bounded controls and shared arithmetic', () => {
  const app = formulaTool('Area','Length','Width','Area','x*y')
  expect(validateProject(app)).toEqual(app)
  expect(calculate('x*y',{x:12,y:3})).toBe('36')
  expect(calculate('x/y',{x:12,y:0})).toBe('—')
  for (const formula of ['location.href','fetch(x)','javascript:alert()','x+missing']) {
    expect(() => formulaTool('Invalid','x','y','value',formula)).toThrow()
  }
})

it('rejects malformed local libraries and unwanted fields', () => {
  expect(() => readProjects('{}')).toThrow()
  expect(() => readProjects(JSON.stringify([{ ...flow('Flow','One\nTwo'), script:'no' }]))).toThrow()
  expect(() => validateProject({kind:'html'})).toThrow()
})
