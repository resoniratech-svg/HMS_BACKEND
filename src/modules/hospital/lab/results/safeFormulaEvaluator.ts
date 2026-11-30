/**
 * Safely evaluates mathematical formulas for calculated lab parameters (e.g. eGFR, LDL, A/G ratio, anion gap).
 * Strict tokenization and AST parsing — NO eval() or Function() constructor.
 * Supported operators: +, -, *, /, %, (, ), ^, and safe math functions: min, max, round, abs, pow, sqrt.
 */

const SAFE_MATH_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  round: Math.round,
  abs: Math.abs,
  pow: Math.pow,
  sqrt: Math.sqrt,
};

export function evaluateSafeFormula(formula: string, variables: Record<string, number>): number {
  const sanitized = formula.trim();
  if (!sanitized) {
    throw new Error('EMPTY_FORMULA');
  }

  // Tokenize expression
  let pos = 0;

  function peek(): string {
    return sanitized.charAt(pos);
  }

  function get(): string {
    return sanitized.charAt(pos++);
  }

  function skipWhitespace(): void {
    while (pos < sanitized.length && /\s/.test(peek())) {
      pos++;
    }
  }

  function parsePrimary(): number {
    skipWhitespace();
    const ch = peek();

    // Parentheses
    if (ch === '(') {
      get(); // consume '('
      const val = parseExpression();
      skipWhitespace();
      if (get() !== ')') {
        throw new Error(`Mismatched parenthesis in formula: ${formula}`);
      }
      return val;
    }

    // Unary negative
    if (ch === '-') {
      get();
      return -parsePrimary();
    }

    // Number literal
    if (/[\d.]/.test(ch)) {
      let numStr = '';
      while (pos < sanitized.length && /[\d.]/.test(peek())) {
        numStr += get();
      }
      const parsed = parseFloat(numStr);
      if (isNaN(parsed)) throw new Error(`Invalid number literal in formula: ${numStr}`);
      return parsed;
    }

    // Identifier: variable name or math function
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (pos < sanitized.length && /[a-zA-Z0-9_]/.test(peek())) {
        ident += get();
      }

      skipWhitespace();
      // Function call
      if (peek() === '(') {
        get(); // consume '('
        const fn = SAFE_MATH_FUNCTIONS[ident.toLowerCase()];
        if (!fn) throw new Error(`Unsupported math function in formula: ${ident}`);
        const args: number[] = [];
        skipWhitespace();
        if (peek() !== ')') {
          while (true) {
            args.push(parseExpression());
            skipWhitespace();
            if (peek() === ',') {
              get();
            } else if (peek() === ')') {
              break;
            } else {
              throw new Error(`Expected ',' or ')' in argument list for ${ident}`);
            }
          }
        }
        get(); // consume ')'
        return fn(...args);
      }

      // Variable lookup (prevent prototype traversal)
      const hasKey = (key: string) => Object.prototype.hasOwnProperty.call(variables, key);
      const matchedKey = hasKey(ident)
        ? ident
        : hasKey(ident.toUpperCase())
        ? ident.toUpperCase()
        : hasKey(ident.toLowerCase())
        ? ident.toLowerCase()
        : null;

      if (!matchedKey || typeof variables[matchedKey] !== 'number' || isNaN(Number(variables[matchedKey]))) {
        throw new Error(`Missing variable in formula calculation: ${ident}`);
      }
      return Number(variables[matchedKey]);
    }

    throw new Error(`Unexpected character in formula '${ch}' at position ${pos}`);
  }

  function parseFactor(): number {
    let left = parsePrimary();
    skipWhitespace();
    while (peek() === '^') {
      get();
      const right = parsePrimary();
      left = Math.pow(left, right);
      skipWhitespace();
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    skipWhitespace();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = get();
      const right = parseFactor();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('DIVISION_BY_ZERO');
        left /= right;
      } else if (op === '%') {
        left %= right;
      }
      skipWhitespace();
    }
    return left;
  }

  function parseExpression(): number {
    let left = parseTerm();
    skipWhitespace();
    while (peek() === '+' || peek() === '-') {
      const op = get();
      const right = parseTerm();
      if (op === '+') left += right;
      else if (op === '-') left -= right;
      skipWhitespace();
    }
    return left;
  }

  const result = parseExpression();
  skipWhitespace();
  if (pos < sanitized.length) {
    throw new Error(`Unexpected trailing characters in formula at position ${pos}`);
  }
  return result;
}
