/**
 * Safe arithmetic for generated mini-apps. Never use eval/Function on model output.
 * Grammar: numbers, identifiers (mini-app control ids), + - * / % ^, parentheses,
 * unary minus, and the functions in FUNCTIONS. Anything else is a parse error.
 */

export const MAX_FORMULA_LENGTH = 300;
const MAX_DEPTH = 32;

const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  abs: Math.abs, sqrt: Math.sqrt, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log, exp: Math.exp,
  min: Math.min, max: Math.max, pow: Math.pow,
};
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };

type Node =
  | { k: "num"; v: number }
  | { k: "var"; name: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "call"; fn: string; args: Node[] };

export class FormulaError extends Error {}

const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([a-zA-Z_][a-zA-Z0-9_]*)|([-+*/%^(),]))/y;

function tokenize(src: string): string[] {
  if (src.length > MAX_FORMULA_LENGTH) throw new FormulaError("formula too long");
  const out: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    if (/^\s*$/.test(src.slice(TOKEN.lastIndex))) break;
    const m = TOKEN.exec(src);
    if (!m) throw new FormulaError(`unexpected character at ${TOKEN.lastIndex}`);
    out.push((m[1] ?? m[2] ?? m[3])!);
  }
  return out;
}

export function parseFormula(src: string): Node {
  const t = tokenize(src);
  let i = 0;
  const peek = () => t[i];
  const eat = (s?: string) => {
    const tok = t[i];
    if (tok === undefined || (s !== undefined && tok !== s)) throw new FormulaError(`expected ${s ?? "token"}`);
    i++;
    return tok;
  };
  const expr = (d: number): Node => {
    if (d > MAX_DEPTH) throw new FormulaError("formula too deep");
    let a = term(d);
    while (peek() === "+" || peek() === "-") { const op = eat(); a = { k: "bin", op, a, b: term(d) }; }
    return a;
  };
  const term = (d: number): Node => {
    let a = unary(d);
    while (peek() === "*" || peek() === "/" || peek() === "%") { const op = eat(); a = { k: "bin", op, a, b: unary(d) }; }
    return a;
  };
  // Unary minus binds looser than ^, so -2^2 = -4; ^ is right-associative.
  const unary = (d: number): Node => {
    if (d > MAX_DEPTH) throw new FormulaError("formula too deep");
    if (peek() === "-") { eat(); return { k: "neg", a: unary(d + 1) }; }
    if (peek() === "+") { eat(); return unary(d + 1); }
    return power(d);
  };
  const power = (d: number): Node => {
    const a = atom(d);
    return peek() === "^" ? (eat(), { k: "bin", op: "^", a, b: unary(d + 1) }) : a;
  };
  const atom = (d: number): Node => {
    const tok = eat();
    if (tok === "(") { const n = expr(d + 1); eat(")"); return n; }
    if (/^\d/.test(tok)) return { k: "num", v: Number(tok) };
    if (/^[a-zA-Z_]/.test(tok)) {
      if (peek() === "(") {
        if (!Object.hasOwn(FUNCTIONS, tok)) throw new FormulaError(`unknown function ${tok}`);
        eat("(");
        const args: Node[] = [];
        if (peek() !== ")") { args.push(expr(d + 1)); while (peek() === ",") { eat(); args.push(expr(d + 1)); } }
        eat(")");
        return { k: "call", fn: tok, args };
      }
      return { k: "var", name: tok };
    }
    throw new FormulaError(`unexpected ${tok}`);
  };
  const n = expr(0);
  if (i !== t.length) throw new FormulaError(`unexpected ${t[i]}`);
  return n;
}

/** Identifiers a formula reads, excluding built-in constants. */
export function formulaVariables(src: string): Set<string> {
  const vars = new Set<string>();
  const walk = (n: Node): void => {
    if (n.k === "var") { if (!Object.hasOwn(CONSTANTS, n.name)) vars.add(n.name); }
    else if (n.k === "neg") walk(n.a);
    else if (n.k === "bin") { walk(n.a); walk(n.b); }
    else if (n.k === "call") n.args.forEach(walk);
  };
  walk(parseFormula(src));
  return vars;
}

/** Evaluates a formula. Returns NaN rather than throwing for math errors (e.g. 0/0); throws FormulaError for bad input. */
export function evaluateFormula(src: string, vars: Readonly<Record<string, number>>): number {
  const ev = (n: Node): number => {
    switch (n.k) {
      case "num": return n.v;
      case "var":
        if (Object.hasOwn(vars, n.name)) return vars[n.name]!;
        if (Object.hasOwn(CONSTANTS, n.name)) return CONSTANTS[n.name]!;
        throw new FormulaError(`unknown variable ${n.name}`);
      case "neg": return -ev(n.a);
      case "call": return FUNCTIONS[n.fn]!(...n.args.map(ev));
      case "bin": {
        const a = ev(n.a), b = ev(n.b);
        switch (n.op) {
          case "+": return a + b;
          case "-": return a - b;
          case "*": return a * b;
          case "/": return a / b;
          case "%": return a % b;
          default: return a ** b;
        }
      }
    }
  };
  return ev(parseFormula(src));
}
