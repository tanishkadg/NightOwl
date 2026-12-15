import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FaqEntry } from '../lib/seo';

interface SeoFaqProps {
  heading?: string;
  faqs: FaqEntry[];
}

export const SeoFaq: React.FC<SeoFaqProps> = ({ heading = 'Frequently Asked Questions', faqs }) => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <section className="no-print mt-12 pt-8 border-t border-[var(--border-hairline)]">
      <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] mb-5">{heading}</h2>
      <div className="space-y-3">
        {faqs.map((faq, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div
              key={faq.question}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                <span>{faq.question}</span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-4 text-sm text-[var(--text-secondary)] leading-relaxed border-t border-[var(--border-hairline)] pt-3">
                  {faq.answer}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
