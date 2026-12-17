import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { StudyProvider } from './context/StudyContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { OfflineIndicator } from './components/PWAControls';
import { WelcomeSetupCard } from './components/WelcomeSetupCard';
import { HomePage } from './pages/HomePage';
import { ExamPlannerPage } from './pages/ExamPlannerPage';
import { MockTestsPage } from './pages/MockTestsPage';
import { QuizMakerPage } from './pages/QuizMakerPage';
import { PomodoroPage } from './pages/PomodoroPage';
import { AttendancePage } from './pages/AttendancePage';
import { DoubtSolverPage } from './pages/DoubtSolverPage';
import { TextbooksPage } from './pages/TextbooksPage';
import { ChatPage } from './pages/ChatPage';
import { FloatingOwlChat } from './components/FloatingOwlChat';

function AppShell() {
  const location = useLocation();
  const isChatRoute =
    location.pathname === '/chat' || location.pathname.startsWith('/chat/');

  const [chatViewportHeight, setChatViewportHeight] = useState<number | null>(null);
  const [mobileKeyboardOpen, setMobileKeyboardOpen] = useState(false);
  const baselineHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 0
  );

  useEffect(() => {
    if (!isChatRoute) {
      setChatViewportHeight(null);
      setMobileKeyboardOpen(false);
      return;
    }

    const updateViewport = () => {
      const vv = window.visualViewport;
      const currentH = vv ? Math.round(vv.height) : window.innerHeight;
      const isMobile = window.innerWidth < 768;

      const activeTag = document.activeElement?.tagName;
      const isInputFocused = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
      if (!isInputFocused && currentH > baselineHeightRef.current - 40) {
        baselineHeightRef.current = Math.max(baselineHeightRef.current, currentH);
      }

      const kbOpen =
        isMobile &&
        (baselineHeightRef.current - currentH > 110 ||
          (isInputFocused && currentH < window.screen.height * 0.72));

      setMobileKeyboardOpen(kbOpen);
      setChatViewportHeight(currentH);

      if (vv && vv.offsetTop > 0) {
        window.scrollTo(0, 0);
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    window.addEventListener('focusin', updateViewport);
    window.addEventListener('focusout', updateViewport);

    return () => {
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('focusin', updateViewport);
      window.removeEventListener('focusout', updateViewport);
    };
  }, [isChatRoute]);

  return (
    <div
      style={
        isChatRoute && chatViewportHeight
          ? { height: `${chatViewportHeight}px` }
          : undefined
      }
      className={`flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-200 ${
        isChatRoute
          ? `h-[100dvh] overflow-hidden ${
              mobileKeyboardOpen
                ? 'pb-0'
                : 'pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0'
            }`
          : 'min-h-screen'
      }`}
    >
      <Navbar hideMobileBottomNav={isChatRoute && mobileKeyboardOpen} />
      <main className={isChatRoute ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'flex-1'}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/exam-planner" element={<ExamPlannerPage />} />
          <Route path="/textbooks" element={<TextbooksPage />} />
          <Route path="/doubt-solver" element={<DoubtSolverPage />} />
          <Route path="/mock-tests" element={<MockTestsPage />} />
          <Route path="/quiz-maker" element={<QuizMakerPage />} />
          <Route path="/pomodoro" element={<PomodoroPage />} />
          <Route path="/attendance-calculator" element={<AttendancePage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!isChatRoute && <Footer />}
      <FloatingOwlChat />
      <OfflineIndicator isChatRoute={isChatRoute} />
      <WelcomeSetupCard />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <StudyProvider>
        <AppShell />
      </StudyProvider>
    </BrowserRouter>
  );
}
