import { useState, useEffect, createContext, useContext } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { getSetting, setSetting } from './services/db'
import AppShell from './components/layout/AppShell'
import Home from './pages/Home'
import Subjects from './pages/Subjects'
import Chapter from './pages/Chapter'
import VideoPlayer from './pages/VideoPlayer'
import PDFViewer from './pages/PDFViewer'
import Notes from './pages/Notes'
import Tests from './pages/Tests'
import TestTake from './pages/TestTake'
import Analytics from './pages/Analytics'
import MistakeBook from './pages/MistakeBook'
import Settings from './pages/Settings'
import FocusMode from './pages/FocusMode'
import StreamPlayer from './pages/StreamPlayer'
import Downloads from './pages/Downloads'
import Alarms from './pages/Alarms'
import ImageViewer from './pages/ImageViewer'
import { initSmartReminders } from './services/smartReminder'
import { requestNotificationPermission } from './services/notification'
import './App.css'

// Theme Context
const ThemeContext = createContext();

export function useTheme() {
  return useContext(ThemeContext);
}

// App Lock Context
const AppLockContext = createContext();

export function useAppLock() {
  return useContext(AppLockContext);
}

function App() {
  const [theme, setTheme] = useState('dark');
  const [isLocked, setIsLocked] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const location = useLocation();

  // Load settings on mount
  useEffect(() => {
    async function loadSettings() {
      try {
        const savedTheme = await getSetting('theme', 'dark');
        setTheme(savedTheme);

        // Check if app lock is enabled
        const appLockEnabled = await getSetting('appLockEnabled', false);
        if (appLockEnabled) {
          setIsLocked(true);
        }
      } catch (error) {
        console.error('Failed to load settings:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadSettings();

    // Initialize smart reminder system
    initSmartReminders().catch(err => console.log('Smart reminders init:', err));

    // Request notification permission
    requestNotificationPermission().catch(() => { });
  }, []);

  // Apply theme to document
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Auto theme switching based on time
  useEffect(() => {
    async function checkAutoTheme() {
      const autoTheme = await getSetting('autoTheme', false);
      if (autoTheme) {
        const hour = new Date().getHours();
        if (hour >= 22 || hour < 7) {
          setTheme('study'); // Eye-friendly at night
        } else if (hour >= 7 && hour < 18) {
          setTheme('light');
        } else {
          setTheme('dark');
        }
      }
    }

    checkAutoTheme();
    const interval = setInterval(checkAutoTheme, 60000); // Check every minute
    return () => clearInterval(interval);
  }, []);

  const changeTheme = async (newTheme) => {
    setTheme(newTheme);
    await setSetting('theme', newTheme);
  };

  const unlock = () => {
    setIsLocked(false);
  };

  if (isLoading) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>Loading Study Organizer...</p>
      </div>
    );
  }

  // Check if we're in fullscreen mode (hide shell)
  const isFullscreen = location.pathname.startsWith('/focus') || location.pathname.startsWith('/stream');

  return (
    <ThemeContext.Provider value={{ theme, setTheme: changeTheme }}>
      <AppLockContext.Provider value={{ isLocked, unlock, setIsLocked }}>
        {isLocked ? (
          <AppLock onUnlock={unlock} />
        ) : (
          <>
            {isFullscreen ? (
              <Routes>
                <Route path="/focus/:resourceId" element={<FocusMode />} />
                <Route path="/stream" element={<StreamPlayer />} />
                <Route path="/stream/:resourceId" element={<StreamPlayer />} />
              </Routes>
            ) : (
              <AppShell>
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/subjects" element={<Subjects />} />
                  <Route path="/subject/:subjectId" element={<Chapter />} />
                  <Route path="/chapter/:chapterId" element={<Chapter />} />
                  <Route path="/video/:resourceId" element={<VideoPlayer />} />
                  <Route path="/pdf/:resourceId" element={<PDFViewer />} />
                  <Route path="/notes/:resourceId" element={<Notes />} />
                  <Route path="/image/:resourceId" element={<ImageViewer />} />
                  <Route path="/tests" element={<Tests />} />
                  <Route path="/test/:testId" element={<TestTake />} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route path="/mistakes" element={<MistakeBook />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="/downloads" element={<Downloads />} />
                  <Route path="/alarms" element={<Alarms />} />
                </Routes>
              </AppShell>
            )}
          </>
        )}
      </AppLockContext.Provider>
    </ThemeContext.Provider>
  );
}

// App Lock Screen Component
function AppLock({ onUnlock }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const savedPin = await getSetting('appLockPin', '');
    if (pin === savedPin) {
      onUnlock();
    } else {
      setError('Incorrect PIN');
      setPin('');
    }
  };

  return (
    <div className="app-lock-screen">
      <div className="app-lock-content">
        <div className="app-lock-icon">🔒</div>
        <h1>Study Organizer</h1>
        <p>Enter PIN to unlock</p>
        <form onSubmit={handleSubmit}>
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ''));
              setError('');
            }}
            placeholder="••••••"
            autoFocus
          />
          {error && <span className="error-text">{error}</span>}
          <button type="submit" className="btn btn-primary">
            Unlock
          </button>
        </form>
      </div>
    </div>
  );
}

export default App
