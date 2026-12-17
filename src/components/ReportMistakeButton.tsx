import React, { useState } from 'react';
import { Check, Flag, Loader2 } from 'lucide-react';
import { useStudy } from '../context/StudyContext';

const WEB3FORMS_ENDPOINT = 'https://api.web3forms.com/submit';
const WEB3FORMS_ACCESS_KEY = '87be1e5c-b6ec-4e38-ae6b-526b73d74264';

interface ReportMistakeButtonProps {
  source: string;
  question: string;
  answer: string;
  className?: string;
}

export const ReportMistakeButton: React.FC<ReportMistakeButtonProps> = ({
  source,
  question,
  answer,
  className = '',
}) => {
  const { profile, prefs } = useStudy();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const handleReport = async () => {
    if (status === 'sending' || status === 'sent') return;
    setStatus('sending');

    const classBoard = `${profile.classYear} ${profile.stream} · ${profile.board} (${profile.medium})`;

    try {
      const response = await fetch(WEB3FORMS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          access_key: WEB3FORMS_ACCESS_KEY,
          subject: `NightOwl AI Mistake Report (${source})`,
          from_name: 'NightOwl App',
          source,
          class_board: classBoard,
          question: question.slice(0, 2000),
          answer: answer.slice(0, 4000),
        }),
      });
      if (!response.ok) {
        throw new Error('Failed to send');
      }
      setStatus('sent');
    } catch {
      setStatus('error');
      window.setTimeout(() => setStatus('idle'), 3000);
    }
  };

  if (status === 'sent') {
    return (
      <span
        className={`no-print inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--status-ok)] ${className}`}
      >
        <Check className="w-3 h-3 shrink-0" />
        <span>{prefs.uiLanguage === 'hinglish' ? 'Reported ✓ Shukriya!' : 'Reported ✓'}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleReport()}
      disabled={status === 'sending'}
      title="Report an AI mistake to the NightOwl team"
      className={`no-print inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--status-bad)] disabled:opacity-60 transition-colors cursor-pointer ${className}`}
    >
      {status === 'sending' ? (
        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
      ) : (
        <Flag className="w-3 h-3 shrink-0" />
      )}
      <span>
        {status === 'sending'
          ? 'Sending...'
          : status === 'error'
            ? 'Retry Report'
            : 'Report Mistake'}
      </span>
    </button>
  );
};
