import React from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareHeart } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { t } from '../lib/i18n';

export const Footer: React.FC = () => {
  const { prefs, setCloudModalOpen, setFeedbackModalOpen } = useStudy();
  const copy = t(prefs.uiLanguage);

  return (
    <footer className="no-print border-t border-[var(--border-hairline)] mt-16 pb-20 md:pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6 text-xs text-[var(--text-muted)]">
        <div className="space-y-1">
          <div className="text-sm font-bold text-[var(--text-primary)]">NightOwl</div>
          <p>{copy.tagline} · {copy.zeroLogin}</p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link to="/exam-planner" className="hover:text-[var(--text-primary)] transition-colors">
            {copy.nav.planner}
          </Link>
          <Link to="/textbooks" className="hover:text-[var(--text-primary)] transition-colors">
            {copy.nav.textbooks}
          </Link>
          <Link to="/doubt-solver" className="hover:text-[var(--text-primary)] transition-colors">
            {copy.nav.doubt}
          </Link>
          <Link to="/mock-tests" className="hover:text-[var(--text-primary)] transition-colors">
            {copy.nav.mocks}
          </Link>
          <Link to="/quiz-maker" className="hover:text-[var(--text-primary)] transition-colors">
            {copy.nav.quizzes}
          </Link>
          <Link to="/pomodoro" className="hover:text-[var(--text-primary)] transition-colors">
            {copy.nav.pomodoro}
          </Link>
          <Link to="/attendance-calculator" className="hover:text-[var(--text-primary)] transition-colors">
            {copy.nav.attendance}
          </Link>
          <Link to="/chat" className="hover:text-[var(--text-primary)] transition-colors">
            {copy.nav.chat}
          </Link>
          <button
            type="button"
            onClick={() => setCloudModalOpen(true)}
            className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {copy.cloudSync}
          </button>
          <button
            type="button"
            onClick={() => setFeedbackModalOpen(true)}
            className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            <MessageSquareHeart className="w-3.5 h-3.5" />
            <span>{copy.feedback.buttonLabel}</span>
          </button>
        </div>
      </div>
    </footer>
  );
};
