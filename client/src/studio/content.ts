import { Artifact, SCHEMA_VERSION, evaluateFormula } from '@beyond/shared'

export type Project = Extract<Artifact, { kind: 'diagram' | 'mini_app' }>
export type Output = 'text' | Project['kind']

export function validateProject(value: unknown): Project {
  const result = Artifact.parse(value)
  if (result.kind !== 'diagram' && result.kind !== 'mini_app') throw new Error('Unsupported project')
  if (result.kind === 'mini_app') {
    const ids = result.data.outputs.map(o => o.id)
    if (new Set(ids).size !== ids.length) throw new Error('Duplicate outputs')
  }
  return result
}

export function makeProject(kind: Project['kind'], title: string, data: unknown): Project {
  return validateProject({ id: 'p' + crypto.randomUUID(), version: SCHEMA_VERSION, kind, title, data })
}

export function flow(title: string, lines: string) {
  const nodes = lines.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map((label,i) => ({ id:'n' + i, label }))
  if (nodes.length < 2) throw new Error('A flow needs at least two steps')
  const edges = nodes.slice(1).map(({ id },i) => ({ from:nodes[i].id, to:id }))
  return makeProject('diagram', title, { layout:'flow', nodes, edges })
}

export function formulaTool(title: string, x: string, y: string, result: string, formula: string) {
  const controls = [x,y].map((label, i) => ({
    type:'slider', id:i ? 'y' : 'x', label, min:0, max:100, step:1, default:i ? 5 : 10,
  }))
  const outputs = [{ id:'result', label:result, formula, decimals:2 }]
  return makeProject('mini_app', title, { controls, outputs })
}

export function calculate(formula: string, inputs: Record<string,number>, decimals=2) {
  const answer = evaluateFormula(formula, inputs)
  return Number.isFinite(answer) ? Number(answer.toFixed(decimals)).toString() : '—'
}

export function readProjects(raw: string | null): Project[] {
  if (!raw) return []
  const list: unknown = JSON.parse(raw)
  if (!Array.isArray(list) || list.length > 50) throw new Error('Invalid library')
  return list.map(validateProject)
}

// Keep the model's output independent of local identity, storage and executable behavior.
export function projectFromAnswer(kind: Project['kind'], answer: string) {
  if (answer.length > 20000) throw new Error('Response too long')
  const result = JSON.parse(answer.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}$/, ''))
  if (!result || typeof result !== 'object' || Object.keys(result).some(k => !['title','data'].includes(k))) {
    throw new Error('Unexpected model response')
  }
  return makeProject(kind, result.title, result.data)
}

export const outputGuide: Record<Output, string> = {
  text: 'Use concise plain text.',
  diagram: 'Return only a JSON object with title (short string) and data. data has exactly layout ("flow"), nodes (2 to 8 objects with id and label), edges (objects with from and to referencing node ids). IDs start with a letter. Use concise educational labels up to 80 characters. No markdown.',
  mini_app: 'Return only a JSON object with title (short string) and data. data contains exactly controls and outputs. controls is an array of 1 to 4 objects with id, type ("slider"), label, min, max, step, default. Use numeric values in range and positive steps. outputs is an array of 1 to 3 objects with id, label and formula. Use alphabetic ids. Formulas are arithmetic strings using only the control ids, numbers, + - * / ^ and parentheses. No code, markup or other fields.',
}
