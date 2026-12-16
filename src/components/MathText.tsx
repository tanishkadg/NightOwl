import React from 'react';
import { BlockMath, InlineMath } from 'react-katex';

interface MathTextProps {
  text: string;
  className?: string;
}

type Segment =
  | { kind: 'text'; value: string }
  | { kind: 'inline'; value: string }
  | { kind: 'block'; value: string };

const STANDALONE_LATEX_REGEX =
  /\\(?:begin\{(?:bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|smallmatrix|cases|aligned|align|array|gather|split)\*?\}|frac|dfrac|tfrac|sqrt|int|iint|sum|prod|lim|vec|hat|bar|overline|underline|binom|cdot|times|div|pm|leq|geq|neq|approx|theta|alpha|beta|gamma|delta|lambda|mu|sigma|omega|phi|psi|pi|Delta|Sigma|Omega|infty|partial|nabla|text|mathrm|mathbf|mathbb)\b/;

const ENGLISH_PROSE_WORD_REGEX =
  /\b(?:the|is|are|was|were|be|been|have|has|had|then|if|when|where|which|what|find|given|calculate|prove|show|determine|evaluate|obtain|let|for|with|from|that|this|these|those|and|but|into|onto|between|about|amount|profit|loss|cost|price|rate|interest|total|value|matrix|inverse|equation|answer|step|therefore|hence|since|because|rupees)\b/i;

const ENV_LATEX_REGEX =
  /\\begin\{((?:bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|smallmatrix|cases|aligned|align|array|gather|split)\*?)\}([\s\S]*?)\\end\{\1\}(?:\^(?:\{[^{}]*\}|[A-Za-z0-9+-]+))?(?:_(?:\{[^{}]*\}|[A-Za-z0-9+-]+))?/g;

const ARG_COMMANDS: Record<string, number> = {
  frac: 2,
  dfrac: 2,
  tfrac: 2,
  binom: 2,
  sqrt: 1,
  vec: 1,
  hat: 1,
  bar: 1,
  overline: 1,
  underline: 1,
  mathrm: 1,
  mathbf: 1,
  mathbb: 1,
  mathcal: 1,
  text: 1,
};

const SYMBOL_COMMANDS = new Set([
  'cdot',
  'times',
  'div',
  'pm',
  'mp',
  'leq',
  'geq',
  'neq',
  'approx',
  'equiv',
  'propto',
  'to',
  'rightarrow',
  'Rightarrow',
  'leftarrow',
  'leftrightarrow',
  'theta',
  'alpha',
  'beta',
  'gamma',
  'delta',
  'epsilon',
  'lambda',
  'mu',
  'sigma',
  'omega',
  'phi',
  'psi',
  'pi',
  'rho',
  'tau',
  'Delta',
  'Sigma',
  'Omega',
  'Theta',
  'Phi',
  'infty',
  'partial',
  'nabla',
  'forall',
  'exists',
  'in',
  'notin',
  'subset',
  'cup',
  'cap',
  'angle',
  'triangle',
  'perp',
  'parallel',
  'degree',
  'int',
  'iint',
  'sum',
  'prod',
  'lim',
  'det',
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'log',
  'ln',
]);

/**
 * Ensures Indian Rupee symbol (₹) renders cleanly inside KaTeX math mode without errors.
 */
function sanitizeMathForKatex(math: string): string {
  return math.replace(/₹/g, '\\text{₹}');
}

function consumeBalancedGroup(str: string, startIdx: number, openChar: string, closeChar: string): number {
  if (str[startIdx] !== openChar) return startIdx;
  let depth = 0;
  let i = startIdx;
  while (i < str.length) {
    if (str[i] === '\\') {
      i += 2;
      continue;
    }
    if (str[i] === openChar) depth += 1;
    else if (str[i] === closeChar) {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return startIdx;
}

function consumeTrailingScript(str: string, startIdx: number): number {
  let cursor = startIdx;
  while (cursor < str.length && (str[cursor] === '^' || str[cursor] === '_')) {
    const next = cursor + 1;
    if (next >= str.length) break;
    if (str[next] === '{') {
      const end = consumeBalancedGroup(str, next, '{', '}');
      if (end > next) {
        cursor = end;
        continue;
      }
      break;
    }
    if (/[A-Za-z0-9*+-]/.test(str[next])) {
      cursor = next + 1;
      continue;
    }
    break;
  }
  return cursor;
}

/**
 * Extracts undelimited inline LaTeX commands (e.g. \frac{1}{2}, \sqrt{x+1}, \theta) from prose lines.
 */
function tokenizeInlineLatexInProseLine(line: string): Segment[] {
  if (!STANDALONE_LATEX_REGEX.test(line)) {
    return line ? [{ kind: 'text', value: line }] : [];
  }

  const out: Segment[] = [];
  let textStart = 0;
  let i = 0;

  const pushText = (endIdx: number) => {
    if (endIdx > textStart) {
      out.push({ kind: 'text', value: line.slice(textStart, endIdx) });
    }
  };

  while (i < line.length) {
    if (line[i] !== '\\') {
      i += 1;
      continue;
    }

    const cmdMatch = /^\\([A-Za-z]+)/.exec(line.slice(i));
    if (!cmdMatch) {
      i += 1;
      continue;
    }

    const cmdName = cmdMatch[1];
    let cursor = i + cmdMatch[0].length;

    if (cmdName in ARG_COMMANDS) {
      const neededArgs = ARG_COMMANDS[cmdName];
      while (cursor < line.length && line[cursor] === ' ') cursor += 1;
      if (cmdName === 'sqrt' && line[cursor] === '[') {
        const optEnd = consumeBalancedGroup(line, cursor, '[', ']');
        if (optEnd > cursor) cursor = optEnd;
      }
      let consumed = 0;
      for (let a = 0; a < neededArgs; a += 1) {
        while (cursor < line.length && line[cursor] === ' ') cursor += 1;
        if (line[cursor] === '{') {
          const end = consumeBalancedGroup(line, cursor, '{', '}');
          if (end > cursor) {
            cursor = end;
            consumed += 1;
          } else {
            break;
          }
        } else {
          break;
        }
      }
      if (consumed > 0) {
        cursor = consumeTrailingScript(line, cursor);
        pushText(i);
        out.push({ kind: 'inline', value: sanitizeMathForKatex(line.slice(i, cursor)) });
        textStart = cursor;
        i = cursor;
        continue;
      }
    } else if (SYMBOL_COMMANDS.has(cmdName)) {
      cursor = consumeTrailingScript(line, cursor);
      // Avoid grabbing plain words if next char is a letter without space
      if (cursor < line.length && /[A-Za-z]/.test(line[cursor])) {
        i += cmdMatch[0].length;
        continue;
      }
      pushText(i);
      out.push({ kind: 'inline', value: sanitizeMathForKatex(line.slice(i, cursor)) });
      textStart = cursor;
      i = cursor;
      continue;
    }

    i += cmdMatch[0].length;
  }

  pushText(line.length);
  return out;
}

function tokenizePlainLineChunk(plain: string): Segment[] {
  const segments: Segment[] = [];
  const lines = plain.split('\n');

  lines.forEach((line, lineIdx) => {
    const trimmed = line.trim();
    if (
      trimmed &&
      STANDALONE_LATEX_REGEX.test(trimmed) &&
      !ENGLISH_PROSE_WORD_REGEX.test(trimmed) &&
      !trimmed.includes('₹')
    ) {
      segments.push({ kind: 'inline', value: sanitizeMathForKatex(trimmed) });
    } else if (line.length > 0) {
      segments.push(...tokenizeInlineLatexInProseLine(line));
    }

    if (lineIdx < lines.length - 1) {
      segments.push({ kind: 'text', value: '\n' });
    }
  });

  return segments;
}

/**
 * Splits plain text outside `$...$` / `\[...\]` / `\(...\)` by standalone LaTeX environments
 * (e.g. `\begin{bmatrix}...\end{bmatrix}`) first, then falls back to line & inline LaTeX wrapping.
 */
function tokenizePlainSegment(plain: string): Segment[] {
  if (!plain) return [];

  const segments: Segment[] = [];
  const envRegex = new RegExp(ENV_LATEX_REGEX.source, 'g');
  let lastIdx = 0;
  let envMatch: RegExpExecArray | null;

  while ((envMatch = envRegex.exec(plain)) !== null) {
    const before = plain.slice(lastIdx, envMatch.index);
    if (before) {
      segments.push(...tokenizePlainLineChunk(before));
    }

    // Use BlockMath when the matrix/environment sits on its own line; InlineMath when inline with text
    const lineStart = plain.lastIndexOf('\n', envMatch.index - 1) + 1;
    const afterIdx = envRegex.lastIndex;
    const lineEndRaw = plain.indexOf('\n', afterIdx);
    const lineEnd = lineEndRaw === -1 ? plain.length : lineEndRaw;
    const prefixOnLine = plain.slice(lineStart, envMatch.index).trim();
    const suffixOnLine = plain.slice(afterIdx, lineEnd).trim();
    const isStandaloneLine = prefixOnLine.length === 0 && suffixOnLine.length === 0;

    segments.push({
      kind: isStandaloneLine ? 'block' : 'inline',
      value: sanitizeMathForKatex(envMatch[0].trim()),
    });
    lastIdx = afterIdx;
  }

  if (lastIdx < plain.length) {
    segments.push(...tokenizePlainLineChunk(plain.slice(lastIdx)));
  }

  return segments;
}

function tokenizeMath(input: string): Segment[] {
  // Repair accidentally double-escaped commands (e.g. \\begin, \\frac) without touching real \\ row breaks
  const normalizedInput = input.replace(
    /(^|[^\\])\\\\(?=(?:begin|end|frac|dfrac|tfrac|sqrt|binom|vec|hat|bar|overline|underline|left|right|theta|alpha|beta|gamma|delta|lambda|mu|sigma|omega|phi|psi|pi|cdot|times|div|pm|leq|geq|neq|approx)\b)/g,
    '$1\\'
  );
  const segments: Segment[] = [];
  // Match explicit delimiters: $$...$$, $...$, \[...\], \(...\)
  const regex = /\$\$([\s\S]+?)\$\$|\$((?:\\\$|[^$])+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(normalizedInput)) !== null) {
    // Guard against unescaped dollar currency prose like "$500 and profit is $200"
    if (match[2] !== undefined && /^\d[\d,]*(\.\d+)?\s+[a-zA-Z]{2,}/.test(match[2].trim())) {
      continue;
    }

    if (match.index > lastIdx) {
      segments.push(...tokenizePlainSegment(normalizedInput.slice(lastIdx, match.index)));
    }
    if (match[1] !== undefined) {
      segments.push({ kind: 'block', value: sanitizeMathForKatex(match[1].trim()) });
    } else if (match[2] !== undefined) {
      segments.push({ kind: 'inline', value: sanitizeMathForKatex(match[2].trim()) });
    } else if (match[3] !== undefined) {
      segments.push({ kind: 'block', value: sanitizeMathForKatex(match[3].trim()) });
    } else if (match[4] !== undefined) {
      segments.push({ kind: 'inline', value: sanitizeMathForKatex(match[4].trim()) });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < normalizedInput.length) {
    segments.push(...tokenizePlainSegment(normalizedInput.slice(lastIdx)));
  }

  return segments;
}

function renderFormattedProse(text: string): React.ReactNode[] {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    const renderedParts = parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={idx} className="font-semibold text-[var(--text-primary)]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
    return (
      <React.Fragment key={lineIdx}>
        {renderedParts}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  if (!text) return null;
  const segments = tokenizeMath(String(text));

  return (
    <span className={`leading-relaxed break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'block') {
          return (
            <span key={idx} className="block my-2 overflow-x-auto">
              <BlockMath
                math={seg.value}
                renderError={(err: Error) => (
                  <code className="text-xs font-mono-nums text-[var(--text-muted)]" title={err.message}>
                    {seg.value}
                  </code>
                )}
              />
            </span>
          );
        }
        if (seg.kind === 'inline') {
          return (
            <InlineMath
              key={idx}
              math={seg.value}
              renderError={(err: Error) => (
                <code className="text-xs font-mono-nums text-[var(--text-muted)]" title={err.message}>
                  {seg.value}
                </code>
              )}
            />
          );
        }
        return <React.Fragment key={idx}>{renderFormattedProse(seg.value)}</React.Fragment>;
      })}
    </span>
  );
};
