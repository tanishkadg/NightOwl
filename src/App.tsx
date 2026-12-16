import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { StudyProvider } from './context/StudyContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { OfflineIndicator } from './components/PWAControls';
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

export default function App() {
  return (
    <BrowserRouter>
      <StudyProvider>
        <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-200">
          <Navbar />
          <main className="flex-1">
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
          <Footer />
          <FloatingOwlChat />
          <OfflineIndicator />
        </div>
      </StudyProvider>
    </BrowserRouter>
  );
}
