import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';
import type { SourceItem } from '../types';

interface MarkdownAnswerProps {
  content: string;
  sources?: SourceItem[];
  onCiteClick: (index: number) => void;
}

function CodeBlock({ language, code }: { language?: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="code-block">
      <div className="code-block-header">
        <span>{language || 'code'}</span>
        <button
          type="button"
          className="btn btn-sm"
          style={{ padding: '2px 7px', fontSize: 11 }}
          onClick={handleCopy}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Replaces standalone citation markers like [1], [2] outside of markdown links/code
 * with custom markdown link syntax [1](#cite-1) so react-markdown renders them cleanly
 * as interactive inline citation pills.
 */
function preprocessCitations(md: string): string {
  // Split around fenced code blocks and inline code so we never rewrite code
  const segments = md.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((seg, i) => {
      if (i % 2 === 1) return seg;
      // Avoid turning [1](https://...) into double links
      return seg.replace(/\[(\d{1,2})\](?!\()/g, '[$1](#cite-$1)');
    })
    .join('');
}

export const MarkdownAnswer: React.FC<MarkdownAnswerProps> = ({
  content,
  sources = [],
  onCiteClick,
}) => {
  const processed = useMemo(() => preprocessCitations(content || ''), [content]);

  return (
    <div className="answer-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href, children, ...props }) {
            if (href && href.startsWith('#cite-')) {
              const num = Number(href.replace('#cite-', ''));
              const matched = sources.find((s, idx) => (s.index ?? idx + 1) === num);
              return (
                <button
                  type="button"
                  className="inline-cite"
                  title={matched ? `${matched.title}${matched.domain ? ` (${matched.domain})` : ''}` : `Source ${num}`}
                  onClick={() => onCiteClick(num)}
                >
                  {num}
                </button>
              );
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
                {children}
              </a>
            );
          },
          pre({ children }) {
            return <>{children}</>;
          },
          code({ className, children }) {
            const raw = String(children ?? '').replace(/\n$/, '');
            const match = /language-(\w+)/.exec(className || '');
            const isBlock = Boolean(match) || raw.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1]} code={raw} />;
            }
            return <code className="inline-code">{raw}</code>;
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
};
