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

type TableAlign = 'left' | 'center' | 'right';

type RichBlock =
  | { kind: 'text'; value: string }
  | { kind: 'svg'; markup: string }
  | { kind: 'table'; headers: string[]; alignments: TableAlign[]; rows: string[][] };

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

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'marker',
  'lineargradient',
  'radialgradient',
  'stop',
  'title',
  'desc',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'opacity',
  'transform',
  'text-anchor',
  'dominant-baseline',
  'font-size',
  'font-weight',
  'font-family',
  'letter-spacing',
  'id',
  'offset',
  'stop-color',
  'stop-opacity',
  'markerwidth',
  'markerheight',
  'refx',
  'refy',
  'orient',
  'marker-end',
  'marker-start',
  'markerunits',
  'dx',
  'dy',
]);

function sanitizeSvgMarkup(rawSvg: string): string | null {
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return null;
  }

  try {
    const parser = new DOMParser();
    // Try XML first; fall back to HTML fragment parsing if an attribute quote/entity was loose
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    let svgEl: Element | null = doc.documentElement;
    if (!svgEl || svgEl.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
      const htmlDoc = parser.parseFromString(rawSvg, 'text/html');
      const found = htmlDoc.querySelector('svg');
      if (!found) return null;
      svgEl = found;
    }

    const cleanNode = (node: Element) => {
      const children = Array.from(node.children);
      for (const child of children) {
        const tag = child.tagName.toLowerCase();
        if (!ALLOWED_SVG_TAGS.has(tag)) {
          child.remove();
          continue;
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          if (
            name.startsWith('on') ||
            !ALLOWED_SVG_ATTRS.has(name) ||
            /javascript:|data:|https?:|\/\//i.test(val)
          ) {
            child.removeAttribute(attr.name);
          }
        }
        cleanNode(child);
      }
    };

    for (const attr of Array.from(svgEl.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim();
      if (
        name.startsWith('on') ||
        (name !== 'xmlns' && !ALLOWED_SVG_ATTRS.has(name)) ||
        /javascript:|data:|https?:|\/\//i.test(val)
      ) {
        svgEl.removeAttribute(attr.name);
      }
    }

    cleanNode(svgEl);

    if (!svgEl.getAttribute('viewBox') && !svgEl.getAttribute('viewbox')) {
      const w = parseFloat(svgEl.getAttribute('width') || '360') || 360;
      const h = parseFloat(svgEl.getAttribute('height') || '220') || 220;
      svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }
    svgEl.removeAttribute('width');
    svgEl.removeAttribute('height');
    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svgEl.setAttribute('class', 'w-full max-w-[440px] h-auto mx-auto block');
    svgEl.setAttribute('role', 'img');

    return new XMLSerializer().serializeToString(svgEl);
  } catch {
    return null;
  }
}

function splitTableCells(rowLine: string): string[] {
  const trimmed = rowLine.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isMarkdownTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  return /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(trimmed);
}

function parseTableAlignments(separatorLine: string): TableAlign[] {
  return splitTableCells(separatorLine).map((cell) => {
    const startsColon = cell.startsWith(':');
    const endsColon = cell.endsWith(':');
    if (startsColon && endsColon) return 'center';
    if (endsColon) return 'right';
    return 'left';
  });
}

function splitTextAndTables(chunk: string): RichBlock[] {
  if (!chunk) return [];
  const lines = chunk.split('\n');
  const blocks: RichBlock[] = [];
  let textBuffer: string[] = [];

  const flushText = () => {
    if (textBuffer.length > 0) {
      const joined = textBuffer.join('\n');
      if (joined.trim().length > 0) {
        blocks.push({ kind: 'text', value: joined });
      }
      textBuffer = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    if (
      i + 1 < lines.length &&
      lines[i].includes('|') &&
      isMarkdownTableSeparator(lines[i + 1])
    ) {
      flushText();
      const headers = splitTableCells(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes('|')) {
        rows.push(splitTableCells(lines[j]));
        j += 1;
      }
      blocks.push({ kind: 'table', headers, alignments, rows });
      i = j;
      continue;
    }

    textBuffer.push(lines[i]);
    i += 1;
  }

  flushText();
  return blocks;
}

function splitRichBlocks(rawText: string): RichBlock[] {
  // Strip accidental code fences around <svg> blocks
  const unwrapped = rawText.replace(
    /```(?:svg|html|xml)?\s*(<svg\b[\s\S]*?<\/svg>)\s*```/gi,
    '$1'
  );

  const svgRegex = /<svg\b[^>]*>[\s\S]*?<\/svg>/gi;
  const blocks: RichBlock[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = svgRegex.exec(unwrapped)) !== null) {
    if (match.index > lastIdx) {
      blocks.push(...splitTextAndTables(unwrapped.slice(lastIdx, match.index)));
    }
    const sanitized = sanitizeSvgMarkup(match[0]);
    if (sanitized) {
      blocks.push({ kind: 'svg', markup: sanitized });
    }
    lastIdx = svgRegex.lastIndex;
  }

  if (lastIdx < unwrapped.length) {
    blocks.push(...splitTextAndTables(unwrapped.slice(lastIdx)));
  }

  return blocks;
}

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
  let normalizedInput = input.replace(
    /(^|[^\\])\\\\(?=(?:begin|end|frac|dfrac|tfrac|sqrt|binom|vec|hat|bar|overline|underline|left|right|theta|alpha|beta|gamma|delta|lambda|mu|sigma|omega|phi|psi|pi|cdot|times|div|pm|leq|geq|neq|approx)\b)/g,
    '$1\\'
  );
  // Ensure Step 1:, Step 2:, etc. always start on a clean separate line
  normalizedInput = normalizedInput.replace(
    /([^\n])\s+((?:\*\*)?Step\s+\d+\s*:)/gi,
    '$1\n\n$2'
  );

  const segments: Segment[] = [];
  const regex = /\$\$([\s\S]+?)\$\$|\$((?:\\\$|[^$])+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(normalizedInput)) !== null) {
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

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderMathTextCore(text: string): React.ReactNode[] {
  const segments = tokenizeMath(text);
  // Group consecutive inline segments by newline so Step N: lines & paragraphs get crisp spacing
  const nodes: React.ReactNode[] = [];

  segments.forEach((seg, idx) => {
    if (seg.kind === 'block') {
      nodes.push(
        <span key={`b-${idx}`} className="block my-2.5 overflow-x-auto">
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
      return;
    }

    if (seg.kind === 'inline') {
      nodes.push(
        <InlineMath
          key={`i-${idx}`}
          math={seg.value}
          renderError={(err: Error) => (
            <code className="text-xs font-mono-nums text-[var(--text-muted)]" title={err.message}>
              {seg.value}
            </code>
          )}
        />
      );
      return;
    }

    const lines = seg.value.split('\n');
    lines.forEach((line, lineIdx) => {
      const trimmed = line.trim();
      const isStepLine = /^(?:\*\*)?Step\s*\d+\s*[:.-]/i.test(trimmed);
      const headingMatch = /^#{2,4}\s+(.+)$/.exec(trimmed);

      if (headingMatch) {
        nodes.push(
          <span
            key={`t-${idx}-${lineIdx}`}
            className="block font-bold text-[var(--text-primary)] mt-2.5 mb-1"
          >
            {renderInlineBold(headingMatch[1])}
          </span>
        );
      } else if (isStepLine) {
        nodes.push(
          <span key={`t-${idx}-${lineIdx}`} className="inline-block mt-2 font-medium">
            {renderInlineBold(line)}
          </span>
        );
      } else if (line.length > 0) {
        nodes.push(<React.Fragment key={`t-${idx}-${lineIdx}`}>{renderInlineBold(line)}</React.Fragment>);
      }

      if (lineIdx < lines.length - 1) {
        const nextLine = lines[lineIdx + 1]?.trim() || '';
        const nextIsEmpty = nextLine.length === 0;
        if (line.length === 0) {
          if (!nextIsEmpty && lineIdx === 0) {
            nodes.push(<span key={`sp-${idx}-${lineIdx}`} className="block h-1.5" />);
          }
        } else if (nextIsEmpty && !headingMatch) {
          nodes.push(<span key={`sp-${idx}-${lineIdx}`} className="block h-2" />);
        } else if (!headingMatch) {
          nodes.push(<br key={`br-${idx}-${lineIdx}`} />);
        }
      }
    });
  });

  return nodes;
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  if (!text) return null;
  const raw = String(text);
  const blocks = splitRichBlocks(raw);

  // Fast inline path when no tables or SVGs are present
  if (blocks.length === 1 && blocks[0].kind === 'text') {
    return (
      <span className={`leading-relaxed break-words ${className}`}>
        {renderMathTextCore(blocks[0].value)}
      </span>
    );
  }

  return (
    <span className={`block leading-relaxed break-words space-y-2.5 ${className}`}>
      {blocks.map((block, bIdx) => {
        if (block.kind === 'svg') {
          return (
            <span
              key={`svg-${bIdx}`}
              className="block my-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: block.markup }}
            />
          );
        }

        if (block.kind === 'table') {
          return (
            <span
              key={`tbl-${bIdx}`}
              className="block my-2.5 overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            >
              <table className="w-full border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-hairline)]">
                    {block.headers.map((header, hIdx) => {
                      const align = block.alignments[hIdx] || 'left';
                      return (
                        <th
                          key={hIdx}
                          className={`px-3 py-2 font-bold text-[var(--text-primary)] border-r border-[var(--border-hairline)] last:border-r-0 whitespace-nowrap ${
                            align === 'right'
                              ? 'text-right tabular-nums'
                              : align === 'center'
                                ? 'text-center'
                                : 'text-left'
                          }`}
                        >
                          {renderMathTextCore(header)}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="border-b border-[var(--border-hairline)] last:border-b-0 even:bg-[var(--bg-subtle)]"
                    >
                      {block.headers.map((_, cIdx) => {
                        const align = block.alignments[cIdx] || 'left';
                        const cellVal = row[cIdx] ?? '';
                        return (
                          <td
                            key={cIdx}
                            className={`px-3 py-2 text-[var(--text-primary)] border-r border-[var(--border-hairline)] last:border-r-0 align-top ${
                              align === 'right'
                                ? 'text-right font-mono-nums'
                                : align === 'center'
                                  ? 'text-center'
                                  : 'text-left'
                            }`}
                          >
                            {renderMathTextCore(cellVal)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </span>
          );
        }

        return (
          <span key={`txt-${bIdx}`} className="block">
            {renderMathTextCore(block.value)}
          </span>
        );
      })}
    </span>
  );
};
