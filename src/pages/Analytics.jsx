import { useState, useEffect } from 'react'
import { Clock, TrendingUp, BookOpen, Flame, Calendar, Target } from 'lucide-react'
import {
    getSubjects, getStudySessions, getTodayStudyTime,
    getCurrentStreak, getTests, getMistakes
} from '../services/db'
import './Analytics.css'

function Analytics() {
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState({
        todayTime: 0,
        weekTime: 0,
        streak: 0,
        totalTests: 0,
        avgScore: 0,
        totalMistakes: 0
    });
    const [subjects, setSubjects] = useState([]);
    const [weeklyData, setWeeklyData] = useState([]);

    useEffect(() => {
        loadAnalytics();
    }, []);

    async function loadAnalytics() {
        try {
            // Load basic stats
            const [todayTime, streak, subjectsData, tests, mistakes] = await Promise.all([
                getTodayStudyTime(),
                getCurrentStreak(),
                getSubjects(),
                getTests(),
                getMistakes()
            ]);

            // Calculate week time
            const weekStart = new Date();
            weekStart.setDate(weekStart.getDate() - 7);
            const sessions = await getStudySessions(weekStart, new Date());
            const weekTime = sessions.reduce((acc, s) => acc + (s.duration || 0), 0);

            // Calculate avg test score
            const completedTests = tests.filter(t => t.completedAt);
            const avgScore = completedTests.length > 0
                ? Math.round(completedTests.reduce((acc, t) => acc + (t.score || 0), 0) / completedTests.length)
                : 0;

            setStats({
                todayTime,
                weekTime,
                streak,
                totalTests: completedTests.length,
                avgScore,
                totalMistakes: mistakes.length
            });

            setSubjects(subjectsData);

            // Generate weekly data for chart
            const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const weekData = [];
            for (let i = 6; i >= 0; i--) {
                const date = new Date();
                date.setDate(date.getDate() - i);
                date.setHours(0, 0, 0, 0);
                const nextDate = new Date(date);
                nextDate.setDate(nextDate.getDate() + 1);

                const daySessions = sessions.filter(s => {
                    const sDate = new Date(s.date);
                    return sDate >= date && sDate < nextDate;
                });

                const dayTime = daySessions.reduce((acc, s) => acc + (s.duration || 0), 0);
                weekData.push({
                    day: days[date.getDay()],
                    minutes: dayTime
                });
            }
            setWeeklyData(weekData);

        } catch (error) {
            console.error('Failed to load analytics:', error);
        } finally {
            setLoading(false);
        }
    }

    const formatTime = (minutes) => {
        const hours = Math.floor(minutes / 60);
        const mins = minutes % 60;
        if (hours > 0) {
            return `${hours}h ${mins}m`;
        }
        return `${mins}m`;
    };

    const maxMinutes = Math.max(...weeklyData.map(d => d.minutes), 60);

    if (loading) {
        return (
            <div className="analytics-page">
                <div className="page-header">
                    <div className="page-header-content">
                        <h1 className="page-header-title">Analytics</h1>
                    </div>
                </div>
                <div className="page-content">
                    <div className="skeleton skeleton-card" style={{ height: '200px' }} />
                </div>
            </div>
        );
    }

    return (
        <div className="analytics-page">
            <div className="page-header">
                <div className="page-header-content">
                    <h1 className="page-header-title">Analytics</h1>
                    <p className="page-header-subtitle">Track your learning progress</p>
                </div>
            </div>

            <div className="page-content">
                {/* Stats Grid */}
                <div className="analytics-stats">
                    <div className="stat-card">
                        <div className="stat-icon" style={{ background: 'var(--color-info-subtle)', color: 'var(--color-info)' }}>
                            <Clock size={20} />
                        </div>
                        <div className="stat-content">
                            <span className="stat-value">{formatTime(stats.todayTime)}</span>
                            <span className="stat-label">Today</span>
                        </div>
                    </div>

                    <div className="stat-card">
                        <div className="stat-icon" style={{ background: 'var(--accent-primary-subtle)', color: 'var(--accent-primary)' }}>
                            <TrendingUp size={20} />
                        </div>
                        <div className="stat-content">
                            <span className="stat-value">{formatTime(stats.weekTime)}</span>
                            <span className="stat-label">This Week</span>
                        </div>
                    </div>

                    <div className="stat-card">
                        <div className="stat-icon" style={{ background: 'var(--color-warning-subtle)', color: 'var(--color-warning)' }}>
                            <Flame size={20} />
                        </div>
                        <div className="stat-content">
                            <span className="stat-value">{stats.streak}</span>
                            <span className="stat-label">Day Streak</span>
                        </div>
                    </div>

                    <div className="stat-card">
                        <div className="stat-icon" style={{ background: 'var(--color-success-subtle)', color: 'var(--color-success)' }}>
                            <Target size={20} />
                        </div>
                        <div className="stat-content">
                            <span className="stat-value">{stats.avgScore}%</span>
                            <span className="stat-label">Avg Score</span>
                        </div>
                    </div>
                </div>

                {/* Weekly Chart */}
                <section className="page-section">
                    <div className="section-header">
                        <h2 className="section-title">Weekly Study Time</h2>
                    </div>
                    <div className="weekly-chart card">
                        <div className="chart-bars">
                            {weeklyData.map((day, i) => (
                                <div key={i} className="chart-bar-container">
                                    <div
                                        className="chart-bar"
                                        style={{ height: `${(day.minutes / maxMinutes) * 100}%` }}
                                    >
                                        {day.minutes > 0 && (
                                            <span className="bar-value">{day.minutes}m</span>
                                        )}
                                    </div>
                                    <span className="bar-label">{day.day}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* Subject Progress */}
                {subjects.length > 0 && (
                    <section className="page-section">
                        <div className="section-header">
                            <h2 className="section-title">Subject Progress</h2>
                        </div>
                        <div className="subject-progress">
                            {subjects.map(subject => (
                                <div key={subject.id} className="subject-progress-item card">
                                    <div className="subject-progress-header">
                                        <span className="subject-icon">{subject.icon}</span>
                                        <span className="subject-name">{subject.name}</span>
                                    </div>
                                    <div className="progress-bar">
                                        <div className="progress-bar-fill" style={{ width: '0%', background: subject.color }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {/* Summary Cards */}
                <section className="page-section">
                    <div className="section-header">
                        <h2 className="section-title">Summary</h2>
                    </div>
                    <div className="summary-cards">
                        <div className="summary-card card">
                            <BookOpen size={24} />
                            <div>
                                <span className="summary-value">{subjects.length}</span>
                                <span className="summary-label">Subjects</span>
                            </div>
                        </div>
                        <div className="summary-card card">
                            <Target size={24} />
                            <div>
                                <span className="summary-value">{stats.totalTests}</span>
                                <span className="summary-label">Tests Taken</span>
                            </div>
                        </div>
                        <div className="summary-card card">
                            <Calendar size={24} />
                            <div>
                                <span className="summary-value">{stats.totalMistakes}</span>
                                <span className="summary-label">Mistakes</span>
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </div>
    );
}

export default Analytics;
