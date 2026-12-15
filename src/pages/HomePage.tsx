import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  FileCheck2,
  Layers,
  Timer,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { t } from '../lib/i18n';
import { usePageSeo } from '../lib/seo';
import { OwlMascot } from '../components/OwlMascot';
import { AdSlot } from '../components/AdSlot';
import { SeoFaq } from '../components/SeoFaq';

const HOME_FAQS = [
  {
    question: 'Is NightOwl really free without login walls?',
    answer:
      'Yes. All 5 tools—Exam Planner, Mock Tests & PYQs, Flashcards & Quiz, Pomodoro Room, and Attendance Calculator—work immediately with zero login walls. Your plans and Mistake Vault save locally on your device, with optional Google Cloud backup.',
  },
  {
    question: 'Which Indian boards and college streams are supported?',
    answer:
      'NightOwl supports CBSE, ICSE, Maharashtra State Board, UP Board, Bihar Board, Rajasthan, Gujarat, Tamil Nadu, Karnataka, West Bengal, and University/College courses across Science (PCM/PCB), Commerce, Arts/Humanities, and Engineering.',
  },
  {
    question: 'Does NightOwl work offline during travel or late-night study?',
    answer:
      'Yes. NightOwl is an installable Progressive Web App (PWA). Your saved exam timetables, flashcard decks, Pomodoro timer, Web Audio ambient sounds, and attendance tracker work completely offline.',
  },
];

export const HomePage: React.FC = () => {
  const { prefs, examPlans, mistakeVault, decks, pomodoroStats } = useStudy();
  const copy = t(prefs.uiLanguage);

  usePageSeo({
    title: 'NightOwl – Free Smart Study Toolkit for Students',
    description:
      'Free, offline-ready study toolkit for CBSE, ICSE, State Board & College students: smart exam planner, board mock tests & PYQs, notes-to-flashcards, Pomodoro room & attendance calculator.',
    faqs: HOME_FAQS,
  });

  const activeMistakesCount = mistakeVault.filter((m) => !m.mastered).length;

  const tools = [
    {
      to: '/exam-planner',
      title: copy.tools.plannerTitle,
      desc: copy.tools.plannerDesc,
      icon: CalendarCheck,
    },
    {
      to: '/mock-tests',
      title: copy.tools.mocksTitle,
      desc: copy.tools.mocksDesc,
      icon: FileCheck2,
    },
    {
      to: '/quiz-maker',
      title: copy.tools.quizTitle,
      desc: copy.tools.quizDesc,
      icon: Layers,
    },
    {
      to: '/pomodoro',
      title: copy.tools.pomodoroTitle,
      desc: copy.tools.pomodoroDesc,
      icon: Timer,
    },
    {
      to: '/attendance-calculator',
      title: copy.tools.attendanceTitle,
      desc: copy.tools.attendanceDesc,
      icon: CheckCircle2,
    },
  ];

  const stats = [
    { label: 'Plans', value: examPlans.length, accent: false },
    { label: 'Mistake Vault', value: activeMistakesCount, accent: false },
    { label: 'Decks', value: decks.length, accent: false },
    { label: 'Focus Time', value: `${pomodoroStats.totalMinutes}m`, accent: true },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
      {/* Compact Welcome Header with Owl Mascot */}
      <section className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <p className="text-xs font-semibold text-[var(--accent)]">
            {copy.tagline} · {copy.zeroLogin}
          </p>
          <h1
            className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight"
            style={{ textWrap: 'balance' }}
          >
            {copy.heroTitle}
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {copy.heroSubtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to="/exam-planner"
              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors min-h-[44px]"
            >
              <span>{copy.startPlanning}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/mock-tests"
              className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-5 py-3 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors min-h-[44px]"
            >
              <span>{copy.tryMocks}</span>
            </Link>
          </div>
        </div>

        <div className="shrink-0 flex items-center justify-center md:pr-2">
          <OwlMascot mood="calm" size={96} />
        </div>
      </section>

      {/* Clean 4-Stat Summary Row */}
      <section aria-label="Study summary" className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-4 flex items-center justify-between gap-3"
          >
            <span className="text-xs font-semibold text-[var(--text-muted)]">{stat.label}</span>
            <span
              className={`text-xl font-extrabold font-mono-nums ${
                stat.accent ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {stat.value}
            </span>
          </div>
        ))}
      </section>

      {/* Spacious 5 Study Tools Grid */}
      <section aria-label="Study tools" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {tools.map((tool) => {
          const Icon = tool.icon;
          return (
            <Link
              key={tool.to}
              to={tool.to}
              className="group rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-7 flex flex-col justify-between gap-5 hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)]/40 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] flex items-center justify-center">
                    <Icon className="w-5 h-5 text-[var(--accent)]" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent)] group-hover:translate-x-0.5 transition-all" />
                </div>
                <h2 className="text-lg font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                  {tool.title}
                </h2>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {tool.desc}
                </p>
              </div>
            </Link>
          );
        })}
      </section>

      <AdSlot slotLabel="NightOwl Study Toolkit Sponsor" />

      <SeoFaq faqs={HOME_FAQS} />
    </div>
  );
};
