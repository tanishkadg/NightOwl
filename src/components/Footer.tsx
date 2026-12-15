import React from 'react';
import { Link } from 'react-router-dom';
import { useStudy } from '../context/StudyContext';

export const Footer: React.FC = () => {
  const { setCloudModalOpen } = useStudy();

  return (
    <footer className="no-print border-t border-[var(--border-hairline)] mt-16 pb-20 md:pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6 text-xs text-[var(--text-muted)]">
        <div className="space-y-1">
          <div className="text-sm font-bold text-[var(--text-primary)]">NightOwl</div>
          <p>Free offline-ready study toolkit for CBSE, ICSE, State Boards & College students.</p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link to="/exam-planner" className="hover:text-[var(--text-primary)] transition-colors">
            Exam Planner
          </Link>
          <Link to="/mock-tests" className="hover:text-[var(--text-primary)] transition-colors">
            Mock Tests & PYQs
          </Link>
          <Link to="/quiz-maker" className="hover:text-[var(--text-primary)] transition-colors">
            Notes Quiz Maker
          </Link>
          <Link to="/pomodoro" className="hover:text-[var(--text-primary)] transition-colors">
            Pomodoro Room
          </Link>
          <Link to="/attendance-calculator" className="hover:text-[var(--text-primary)] transition-colors">
            Attendance Calculator
          </Link>
          <button
            type="button"
            onClick={() => setCloudModalOpen(true)}
            className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            Cloud Sync
          </button>
        </div>
      </div>
    </footer>
  );
};
