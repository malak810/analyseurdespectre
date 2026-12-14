export type CompiledExpression = (tSec: number) => number;

interface ParseResult {
  fn: CompiledExpression | null;
  error: string | null;
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  tau: Math.PI * 2,
  e: Math.E,
};

const FUNCTIONS_1: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  abs: Math.abs,
  exp: Math.exp,
  sqrt: (x) => (x >= 0 ? Math.sqrt(x) : 0),
  ln: (x) => (x > 0 ? Math.log(x) : 0),
  log: (x) => (x > 0 ? Math.log10(x) : 0),
  sign: Math.sign,
  floor: Math.floor,
  ceil: Math.ceil,
  step: (x) => (x >= 0 ? 1 : 0),
  u: (x) => (x >= 0 ? 1 : 0),
  rect: (x) => (Math.abs(x) <= 0.5 ? 1 : 0),
  sinc: (x) => (Math.abs(x) < 1e-8 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)),
  square: (x) => (Math.sin(x) >= 0 ? 1 : -1),
  tri: (x) => (2 / Math.PI) * Math.asin(Math.sin(x)),
  saw: (x) => {
    const p = x / (2 * Math.PI);
    return 2 * (p - Math.floor(p + 0.5));
  },
};

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.trim();

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number literal (including scientific notation like 1e3)
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[0-9.]/.test(s[i])) {
        numStr += s[i++];
      }
      if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
        const next = s[i + 1];
        if (next && (/[0-9]/.test(next) || ((next === '+' || next === '-') && /[0-9]/.test(s[i + 2] ?? '')))) {
          numStr += s[i++];
          if (s[i] === '+' || s[i] === '-') numStr += s[i++];
          while (i < s.length && /[0-9]/.test(s[i])) numStr += s[i++];
        }
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) {
        throw new Error(`Nombre invalide : ${numStr}`);
      }
      tokens.push({ type: 'num', value: val });
      continue;
    }

    // Identifiers (variables / functions)
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      tokens.push({ type: 'ident', value: id.toLowerCase() });
      continue;
    }

    if (ch === '*' && s[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^' });
      i += 2;
      continue;
    }

    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }

    throw new Error(`Caractère inattendu : "${ch}"`);
  }

  // Insert implicit multiplication (e.g., 2*pi -> 2pi, 3cos(t), (t)(t+1))
  const withImplicit: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const curr = tokens[idx];
    const prev = withImplicit[withImplicit.length - 1];
    if (prev) {
      const prevIsVal =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && !(prev.value in FUNCTIONS_1));
      const currStartsVal =
        curr.type === 'num' || curr.type === 'ident' || curr.type === 'lparen';
      if (prevIsVal && currStartsVal) {
        withImplicit.push({ type: 'op', value: '*' });
      }
    }
    withImplicit.push(curr);
  }

  return withImplicit;
}

export function compileMathExpression(rawExpr: string): ParseResult {
  const trimmed = rawExpr.trim();
  if (!trimmed) {
    return { fn: null, error: 'Entrez une expression en fonction de t (ex: 5*cos(2*pi*1000*t))' };
  }

  try {
    const tokens = tokenize(trimmed);
    let pos = 0;

    const peek = (): Token | undefined => tokens[pos];
    const consume = (): Token => tokens[pos++];

    const parseExpr = (): ((t: number) => number) => {
      let left = parseTerm();
      while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
        const op = (consume() as { value: string }).value;
        const right = parseTerm();
        const prevLeft = left;
        left = op === '+' ? (t) => prevLeft(t) + right(t) : (t) => prevLeft(t) - right(t);
      }
      return left;
    };

    const parseTerm = (): ((t: number) => number) => {
      let left = parsePower();
      while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) {
        const op = (consume() as { value: string }).value;
        const right = parsePower();
        const prevLeft = left;
        left =
          op === '*'
            ? (t) => prevLeft(t) * right(t)
            : (t) => {
                const denom = right(t);
                return denom === 0 ? 0 : prevLeft(t) / denom;
              };
      }
      return left;
    };

    const parsePower = (): ((t: number) => number) => {
      const base = parseUnary();
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
        consume();
        const exp = parsePower();
        return (t) => Math.pow(base(t), exp(t));
      }
      return base;
    };

    const parseUnary = (): ((t: number) => number) => {
      if (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
        const op = (consume() as { value: string }).value;
        const operand = parseUnary();
        return op === '-' ? (t) => -operand(t) : operand;
      }
      return parsePrimary();
    };

    const parsePrimary = (): ((t: number) => number) => {
      const tok = peek();
      if (!tok) {
        throw new Error('Expression incomplète');
      }

      if (tok.type === 'num') {
        consume();
        const val = tok.value;
        return () => val;
      }

      if (tok.type === 'lparen') {
        consume();
        const inner = parseExpr();
        if (peek()?.type !== 'rparen') {
          throw new Error('Parenthèse fermante ")" manquante');
        }
        consume();
        return inner;
      }

      if (tok.type === 'ident') {
        consume();
        const name = tok.value;

        if (peek()?.type === 'lparen') {
          consume();
          const arg = parseExpr();
          if (peek()?.type !== 'rparen') {
            throw new Error(`Parenthèse fermante ")" manquante après ${name}(...)`);
          }
          consume();
          const fn = FUNCTIONS_1[name];
          if (!fn) {
            throw new Error(`Fonction inconnue : ${name}`);
          }
          return (t) => fn(arg(t));
        }

        if (name === 't') {
          return (t) => t;
        }
        if (name in CONSTANTS) {
          const c = CONSTANTS[name];
          return () => c;
        }
        throw new Error(`Variable ou constante inconnue : ${name}`);
      }

      throw new Error('Syntaxe invalide');
    };

    const astFn = parseExpr();
    if (pos < tokens.length) {
      throw new Error('Caractères excédentaires en fin d’expression');
    }

    // Smoke test at t = 0 and t = 0.0005
    const test0 = astFn(0);
    const test1 = astFn(0.0005);
    if (!Number.isFinite(test0) && !Number.isFinite(test1)) {
      throw new Error('L’expression produit une valeur non finie');
    }

    const safeFn: CompiledExpression = (tSec: number) => {
      const v = astFn(tSec);
      return Number.isFinite(v) ? v : 0;
    };

    return { fn: safeFn, error: null };
  } catch (err) {
    return {
      fn: null,
      error: err instanceof Error ? err.message : 'Erreur de syntaxe',
    };
  }
}

// Fast iterative radix-2 Cooley-Tukey FFT (N must be power of 2)
function fftRadix2(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tmpRe = re[i];
      re[i] = re[j];
      re[j] = tmpRe;
      const tmpIm = im[i];
      im[i] = im[j];
      im[j] = tmpIm;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

export interface CustomSpectralAnalysis {
  dcOffset: number;
  tones: Array<{
    id: string;
    label: string;
    freq: number;
    amp: number;
    phaseDeg: number;
  }>;
  envelope: Array<{ freq: number; amp: number }>;
}

export function analyzeCustomExpressionSpectrum(
  fn: CompiledExpression,
  maxDisplayFreq: number
): CustomSpectralAnalysis {
  // Sample over T = 0.02 s (20 ms) with N = 2048 => fs_sim = 102,400 Hz, df = 50 Hz
  const N = 2048;
  const durationSec = 0.02;
  const dt = durationSec / N;
  const df = 1 / durationSec; // 50 Hz bin spacing

  const re = new Float64Array(N);
  const im = new Float64Array(N);

  for (let n = 0; n < N; n++) {
    re[n] = fn(n * dt);
  }

  fftRadix2(re, im);

  const halfBins = N / 2;
  const mags = new Float64Array(halfBins);
  const phases = new Float64Array(halfBins);

  // DC magnitude = |X[0]| / N; positive AC cosine amplitude = 2 * |X[k]| / N
  const dcRaw = re[0] / N;
  const dcOffset = Math.abs(dcRaw) > 0.02 ? Math.round(dcRaw * 1000) / 1000 : 0;

  let maxMag = 0;
  for (let k = 1; k < halfBins; k++) {
    const m = (2 * Math.hypot(re[k], im[k])) / N;
    mags[k] = m;
    phases[k] = (Math.atan2(im[k], re[k]) * 180) / Math.PI;
    if (m > maxMag) maxMag = m;
  }

  // Build smooth envelope (bilateral half-amplitude convention A/2) up to maxDisplayFreq
  const envelope: Array<{ freq: number; amp: number }> = [];
  const maxBin = Math.min(halfBins - 1, Math.ceil(maxDisplayFreq / df));
  for (let k = 0; k <= maxBin; k++) {
    const freq = k * df;
    const amp = k === 0 ? Math.abs(dcOffset) : mags[k] / 2;
    envelope.push({ freq, amp });
  }

  // Extract dominant spectral peaks
  const threshold = Math.max(0.03, maxMag * 0.035);
  const peaks: Array<{ freq: number; amp: number; phaseDeg: number }> = [];

  for (let k = 1; k < halfBins - 1; k++) {
    const m = mags[k];
    if (m > threshold && m >= mags[k - 1] && m > mags[k + 1]) {
      // Parabolic interpolation for sub-bin frequency accuracy
      const alpha = mags[k - 1];
      const beta = mags[k];
      const gamma = mags[k + 1];
      const denom = alpha - 2 * beta + gamma;
      const p = denom !== 0 ? (0.5 * (alpha - gamma)) / denom : 0;
      const interpFreq = Math.round((k + Math.max(-0.5, Math.min(0.5, p))) * df);
      const cleanFreq = Math.abs(interpFreq - k * df) <= 3 ? k * df : interpFreq;

      peaks.push({
        freq: cleanFreq,
        amp: Math.round(m * 1000) / 1000,
        phaseDeg: Math.round(phases[k] * 10) / 10,
      });
    }
  }

  peaks.sort((a, b) => b.amp - a.amp);
  const topPeaks = peaks.slice(0, 12).sort((a, b) => a.freq - b.freq);

  return {
    dcOffset: Math.max(0, dcOffset),
    tones: topPeaks.map((pk, i) => ({
      id: `custom-pk-${i}`,
      label: `C${i + 1}`,
      freq: pk.freq,
      amp: pk.amp,
      phaseDeg: pk.phaseDeg,
    })),
    envelope,
  };
}

export function expressionToPython(rawExpr: string): string {
  return rawExpr
    .trim()
    .replace(/\*\*/g, '^')
    .replace(/\bpi\b/gi, 'np.pi')
    .replace(/\btau\b/gi, '(2*np.pi)')
    .replace(/\b(sin|cos|tan|abs|exp|sqrt|sign|floor|ceil)\b/gi, (m) => `np.${m.toLowerCase()}`)
    .replace(/\bln\b/gi, 'np.log')
    .replace(/\blog\b/gi, 'np.log10')
    .replace(/\bsinc\b/gi, 'np.sinc')
    .replace(/\^/g, '**');
}
