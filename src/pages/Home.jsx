import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
    BookOpen, Clock, Flame, Trophy, Play, FileText,
    PenLine, ArrowRight, Plus, Target, TrendingUp
} from 'lucide-react'
import {
    getSubjects, getRecentResources, getTodayStudyTime,
    getCurrentStreak, recordStreak
} from '../services/db'
import './Home.css'

function Home() {
    const [subjects, setSubjects] = useState([]);
    const [recentResources, setRecentResources] = useState([]);
    const [studyTime, setStudyTime] = useState(0);
    const [streak, setStreak] = useState(0);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadData();
    }, []);

    async function loadData() {
        try {
            const [subjectsData, recentData, time, currentStreak] = await Promise.all([
                getSubjects(),
                getRecentResources(5),
                getTodayStudyTime(),
                getCurrentStreak()
            ]);

            setSubjects(subjectsData);
            setRecentResources(recentData);
            setStudyTime(time);
            setStreak(currentStreak);

            // Record today's streak if user opens app
            await recordStreak();
        } catch (error) {
            console.error('Failed to load home data:', error);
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

    const getResourceIcon = (type) => {
        switch (type) {
            case 'video': return Play;
            case 'pdf': return FileText;
            case 'note': return PenLine;
            default: return FileText;
        }
    };

    const getResourcePath = (resource) => {
        switch (resource.type) {
            case 'video': return `/video/${resource.id}`;
            case 'pdf': return `/pdf/${resource.id}`;
            case 'note': return `/notes/${resource.id}`;
            default: return '#';
        }
    };

    if (loading) {
        return (
            <div className="page-content">
                <div className="home-skeleton">
                    <div className="skeleton skeleton-card" />
                    <div className="skeleton skeleton-card" />
                    <div className="skeleton skeleton-card" />
                </div>
            </div>
        );
    }

    return (
        <div className="home-page">
            {/* Header */}
            <header className="home-header">
                <div className="home-greeting">
                    <h1>Study Organizer</h1>
                    <p>Welcome back! Let's continue learning.</p>
                </div>
            </header>

            {/* Stats Cards */}
            <div className="page-content">
                <div className="stats-grid">
                    <div className="stat-card">
                        <div className="stat-icon" style={{ background: 'var(--color-info-subtle)', color: 'var(--color-info)' }}>
                            <Clock size={20} />
                        </div>
                        <div className="stat-content">
                            <span className="stat-value">{formatTime(studyTime)}</span>
                            <span className="stat-label">Today</span>
                        </div>
                    </div>

                    <div className="stat-card">
                        <div className="stat-icon" style={{ background: 'var(--color-warning-subtle)', color: 'var(--color-warning)' }}>
                            <Flame size={20} />
                        </div>
                        <div className="stat-content">
                            <span className="stat-value">{streak}</span>
                            <span className="stat-label">Day Streak</span>
                        </div>
                    </div>

                    <div className="stat-card">
                        <div className="stat-icon" style={{ background: 'var(--color-success-subtle)', color: 'var(--color-success)' }}>
                            <BookOpen size={20} />
                        </div>
                        <div className="stat-content">
                            <span className="stat-value">{subjects.length}</span>
                            <span className="stat-label">Subjects</span>
                        </div>
                    </div>

                    <div className="stat-card">
                        <div className="stat-icon" style={{ background: 'var(--accent-primary-subtle)', color: 'var(--accent-primary)' }}>
                            <Trophy size={20} />
                        </div>
                        <div className="stat-content">
                            <span className="stat-value">0</span>
                            <span className="stat-label">Tests</span>
                        </div>
                    </div>
                </div>

                {/* Quick Actions */}
                <section className="page-section">
                    <div className="section-header">
                        <h2 className="section-title">Quick Actions</h2>
                    </div>
                    <div className="quick-actions">
                        <Link to="/subjects" className="action-card">
                            <div className="action-icon">
                                <Plus size={24} />
                            </div>
                            <span>Add Subject</span>
                        </Link>
                        <Link to="/tests" className="action-card">
                            <div className="action-icon">
                                <Target size={24} />
                            </div>
                            <span>Take Test</span>
                        </Link>
                        <Link to="/analytics" className="action-card">
                            <div className="action-icon">
                                <TrendingUp size={24} />
                            </div>
                            <span>Analytics</span>
                        </Link>
                        <Link to="/mistakes" className="action-card">
                            <div className="action-icon">
                                <PenLine size={24} />
                            </div>
                            <span>Mistakes</span>
                        </Link>
                    </div>
                </section>

                {/* Continue Learning */}
                {recentResources.length > 0 && (
                    <section className="page-section">
                        <div className="section-header">
                            <h2 className="section-title">Continue Learning</h2>
                            <Link to="/subjects" className="section-action">
                                See all <ArrowRight size={14} />
                            </Link>
                        </div>
                        <div className="recent-list">
                            {recentResources.map(resource => {
                                const Icon = getResourceIcon(resource.type);
                                return (
                                    <Link
                                        key={resource.id}
                                        to={getResourcePath(resource)}
                                        className="recent-item card card-hover"
                                    >
                                        <div className="recent-icon">
                                            <Icon size={20} />
                                        </div>
                                        <div className="recent-content">
                                            <h3 className="recent-title truncate">{resource.title}</h3>
                                            <p className="recent-meta">
                                                {resource.type === 'video' && `${resource.metadata?.watchedPercent || 0}% watched`}
                                                {resource.type === 'pdf' && `Page ${resource.metadata?.lastPage || 1}`}
                                                {resource.type === 'note' && 'Note'}
                                            </p>
                                        </div>
                                        <div className="recent-progress">
                                            {resource.type === 'video' && (
                                                <div className="progress-bar" style={{ width: '60px' }}>
                                                    <div
                                                        className="progress-bar-fill"
                                                        style={{ width: `${resource.metadata?.watchedPercent || 0}%` }}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* Subjects Overview */}
                {subjects.length > 0 ? (
                    <section className="page-section">
                        <div className="section-header">
                            <h2 className="section-title">Your Subjects</h2>
                            <Link to="/subjects" className="section-action">
                                Manage <ArrowRight size={14} />
                            </Link>
                        </div>
                        <div className="subjects-grid">
                            {subjects.slice(0, 6).map(subject => (
                                <Link
                                    key={subject.id}
                                    to={`/subject/${subject.id}`}
                                    className="subject-card card card-hover"
                                    style={{ '--subject-color': subject.color || 'var(--accent-primary)' }}
                                >
                                    <div className="subject-icon">
                                        {subject.icon || '📚'}
                                    </div>
                                    <h3 className="subject-name truncate">{subject.name}</h3>
                                </Link>
                            ))}
                        </div>
                    </section>
                ) : (
                    <section className="page-section">
                        <div className="empty-state">
                            <div className="empty-state-icon">📚</div>
                            <h3 className="empty-state-title">No subjects yet</h3>
                            <p className="empty-state-text">
                                Create your first subject to start organizing your study materials.
                            </p>
                            <Link to="/subjects" className="btn btn-primary">
                                <Plus size={18} />
                                Add Subject
                            </Link>
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
}

export default Home;
