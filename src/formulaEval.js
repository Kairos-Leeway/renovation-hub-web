/**
 * Safe arithmetic & formula evaluator (no eval / no Function constructor).
 * Supports: + - * / ( ) unary -, numbers, {varKey}, and functions: round, min, max, abs.
 */
export function evalFormula(expr, vars = {}) {
  if (!expr || typeof expr !== 'string') return null
  const replaced = expr.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
    const raw = vars[key]
    if (raw === null || raw === undefined || raw === '') return '0'
    const num = Number(raw)
    return Number.isFinite(num) ? String(num) : '0'
  })
  const tokens = tokenize(replaced)
  if (!tokens) return null
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  function parseExpr() {
    let val = parseTerm()
    if (val === null) return null
    while (peek() === '+' || peek() === '-') {
      const op = consume()
      const right = parseTerm()
      if (right === null) return null
      val = op === '+' ? val + right : val - right
    }
    return val
  }

  function parseTerm() {
    let val = parseUnary()
    if (val === null) return null
    while (peek() === '*' || peek() === '/') {
      const op = consume()
      const right = parseUnary()
      if (right === null) return null
      if (op === '/') {
        if (right === 0) return null
        val = val / right
      } else {
        val = val * right
      }
    }
    return val
  }

  function parseUnary() {
    if (peek() === '-') {
      consume()
      const v = parseUnary()
      return v === null ? null : -v
    }
    if (peek() === '+') {
      consume()
      return parseUnary()
    }
    return parsePrimary()
  }

  function parsePrimary() {
    const tok = peek()
    if (tok === undefined) return null
    if (typeof tok === 'number') {
      consume()
      return tok
    }
    if (tok === '(') {
      consume()
      const val = parseExpr()
      if (peek() !== ')') return null
      consume()
      return val
    }
    if (typeof tok === 'string' && /^[a-z]+$/.test(tok)) {
      const fn = consume()
      if (peek() !== '(') return null
      consume()
      const args = []
      if (peek() !== ')') {
        while (true) {
          const arg = parseExpr()
          if (arg === null) return null
          args.push(arg)
          if (peek() === ',') consume()
          else break
        }
      }
      if (peek() !== ')') return null
      consume()
      return applyFunc(fn, args)
    }
    return null
  }

  const result = parseExpr()
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) return null
  return Math.round(result * 10000) / 10000
}

function applyFunc(fn, args) {
  if (!args.length) return null
  switch (fn) {
    case 'abs': return Math.abs(args[0])
    case 'min': return Math.min(...args)
    case 'max': return Math.max(...args)
    case 'round': {
      const digits = args.length > 1 ? Math.max(0, Math.min(6, Math.trunc(args[1]))) : 0
      const factor = Math.pow(10, digits)
      return Math.round(args[0] * factor) / factor
    }
    default: return null
  }
}

function tokenize(str) {
  const tokens = []
  let i = 0
  while (i < str.length) {
    const ch = str[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if ('+-*/(),'.includes(ch)) {
      tokens.push(ch)
      i++
      continue
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = ''
      while (i < str.length && /[0-9.]/.test(str[i])) {
        numStr += str[i++]
      }
      const n = Number(numStr)
      if (!Number.isFinite(n)) return null
      tokens.push(n)
      continue
    }
    if (/[a-z]/i.test(ch)) {
      let id = ''
      while (i < str.length && /[a-z]/i.test(str[i])) {
        id += str[i++].toLowerCase()
      }
      tokens.push(id)
      continue
    }
    return null
  }
  return tokens
}
