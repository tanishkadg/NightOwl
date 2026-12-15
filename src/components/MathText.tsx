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
  /\\(?:begin\{(?:bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|cases|aligned|array)\}|frac|dfrac|tfrac|sqrt|int|iint|sum|prod|lim|vec|hat|bar|overline|underline|binom|cdot|times|div|pm|leq|geq|neq|approx|theta|alpha|beta|gamma|delta|lambda|mu|sigma|omega|phi|psi|pi|Delta|Sigma|Omega|infty|partial|nabla|text|mathrm|mathbf|mathbb)\b/;

const ENGLISH_PROSE_WORD_REGEX =
  /\b(?:the|is|are|was|were|be|been|have|has|had|then|if|when|where|which|what|find|given|calculate|prove|show|determine|evaluate|obtain|let|for|with|from|that|this|these|those|and|but|into|onto|between|about|amount|profit|loss|cost|price|rate|interest|total|value|matrix|inverse|equation|answer|step|therefore|hence|since|because|rupees)\b/i;

/**
 * Only wraps an entire string in `$...$` when:
 * 1. It contains NO existing `$`, `\[`, or `\(` delimiters,
 * 2. It contains raw LaTeX commands (like `\begin{bmatrix}` or `\frac`), AND
 * 3. It is a standalone math expression (no normal English sentence words or `₹` prose).
 */
function prepareMathString(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  // Check if string already uses explicit $...$ or $$...$$ delimiters
  const hasDollarDelimiters = /(?:^|[^\\])\$/.test(raw);
  if (hasDollarDelimiters) {
    // Strictly split by existing $ delimiters without ever injecting extra $
    return raw;
  }

  // Convert \[...\] and \(...\) delimiters only when no $ delimiters exist
  if (/\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/.test(raw)) {
    return raw
      .replace(/\\\[([\s\S]+?)\\\]/g, (_m, inner: string) => `$$${inner}$$`)
      .replace(/\\\(([\s\S]+?)\\\)/g, (_m, inner: string) => `$${inner}$`);
  }

  // Only auto-wrap if the ENTIRE string is a standalone math expression (e.g. MCQ option "\begin{bmatrix}...\end{bmatrix}" or "\frac{3}{4}")
  if (
    STANDALONE_LATEX_REGEX.test(trimmed) &&
    !ENGLISH_PROSE_WORD_REGEX.test(trimmed) &&
    !trimmed.includes('₹')
  ) {
    return `$${trimmed}$`;
  }

  return raw;
}

/**
 * Ensures Indian Rupee symbol (₹) renders cleanly inside KaTeX math mode without errors.
 */
function sanitizeMathForKatex(math: string): string {
  return math.replace(/₹/g, '\\text{₹}');
}

function tokenizeMath(input: string): Segment[] {
  const prepared = prepareMathString(input);
  const segments: Segment[] = [];
  // Match $$...$$ first, then $...$ (strictly splitting by existing $ delimiters)
  const regex = /\$\$([\s\S]+?)\$\$|\$((?:\\\$|[^$])+?)\$/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(prepared)) !== null) {
    // Guard against unescaped dollar currency prose like "$500 and profit is $200"
    if (match[2] !== undefined && /^\d[\d,]*(\.\d+)?\s+[a-zA-Z]{2,}/.test(match[2].trim())) {
      continue;
    }

    if (match.index > lastIdx) {
      segments.push({ kind: 'text', value: prepared.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined) {
      segments.push({ kind: 'block', value: sanitizeMathForKatex(match[1].trim()) });
    } else if (match[2] !== undefined) {
      segments.push({ kind: 'inline', value: sanitizeMathForKatex(match[2].trim()) });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < prepared.length) {
    segments.push({ kind: 'text', value: prepared.slice(lastIdx) });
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
