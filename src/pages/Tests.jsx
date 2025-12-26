import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Play, Clock, CheckCircle, FileText, XCircle } from 'lucide-react'
import { getTests, getSubjects, getChapters, createTest } from '../services/db'
import { generateTest } from '../services/gemini'
import './Tests.css'

function Tests() {
    const navigate = useNavigate();
    const [tests, setTests] = useState([]);
    const [subjects, setSubjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [creating, setCreating] = useState(false);

    // Test config
    const [config, setConfig] = useState({
        title: '',
        subjectId: '',
        chapterId: '',
        questionCount: 10,
        difficulty: 'medium',
        types: ['mcq'],
        timeLimit: 30
    });

    const [chapters, setChapters] = useState([]);

    useEffect(() => {
        loadData();
    }, []);

    useEffect(() => {
        loadChapters();
    }, [config.subjectId]);

    async function loadData() {
        try {
            const [testsData, subjectsData] = await Promise.all([
                getTests(),
                getSubjects()
            ]);
            setTests(testsData);
            setSubjects(subjectsData);
        } catch (error) {
            console.error('Failed to load tests:', error);
        } finally {
            setLoading(false);
        }
    }

    async function loadChapters() {
        if (config.subjectId) {
            const chaptersData = await getChapters(parseInt(config.subjectId));
            setChapters(chaptersData);
        } else {
            setChapters([]);
        }
    }

    async function handleCreateTest(e) {
        e.preventDefault();
        if (!config.title.trim()) return;

        setCreating(true);
        try {
            // Create test record first
            const test = await createTest({
                title: config.title,
                scope: {
                    subjectIds: config.subjectId ? [parseInt(config.subjectId)] : [],
                    chapterIds: config.chapterId ? [parseInt(config.chapterId)] : []
                },
                config: {
                    questionCount: config.questionCount,
                    difficulty: config.difficulty,
                    timeLimit: config.timeLimit,
                    types: config.types
                },
                questions: [],
                answers: []
            });

            // Navigate to test page
            navigate(`/test/${test.id}`);
        } catch (error) {
            console.error('Failed to create test:', error);
            alert('Failed to create test. Please try again.');
        } finally {
            setCreating(false);
        }
    }

    const toggleType = (type) => {
        if (config.types.includes(type)) {
            setConfig({ ...config, types: config.types.filter(t => t !== type) });
        } else {
            setConfig({ ...config, types: [...config.types, type] });
        }
    };

    if (loading) {
        return (
            <div className="tests-page">
                <div className="page-header">
                    <div className="page-header-content">
                        <h1 className="page-header-title">Tests</h1>
                    </div>
                </div>
                <div className="page-content">
                    <div className="skeleton skeleton-card" style={{ height: '100px' }} />
                </div>
            </div>
        );
    }

    return (
        <div className="tests-page">
            <div className="page-header">
                <div className="page-header-content">
                    <h1 className="page-header-title">Tests</h1>
                    <p className="page-header-subtitle">{tests.length} tests taken</p>
                </div>
                <div className="page-header-actions">
                    <Link to="/mistakes" className="btn btn-secondary">
                        <XCircle size={18} />
                        Mistakes
                    </Link>
                    <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
                        <Plus size={18} />
                        Create
                    </button>
                </div>
            </div>

            <div className="page-content">
                {tests.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-state-icon">📝</div>
                        <h3 className="empty-state-title">No tests yet</h3>
                        <p className="empty-state-text">
                            Create AI-powered tests from your study materials.
                        </p>
                        <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
                            <Plus size={18} />
                            Create Test
                        </button>
                    </div>
                ) : (
                    <div className="tests-list">
                        {tests.map(test => (
                            <Link key={test.id} to={`/test/${test.id}`} className="test-item card card-hover">
                                <div className="test-icon">
                                    {test.completedAt ? (
                                        <CheckCircle size={24} className="completed" />
                                    ) : (
                                        <FileText size={24} />
                                    )}
                                </div>
                                <div className="test-info">
                                    <h3 className="test-title">{test.title}</h3>
                                    <p className="test-meta">
                                        {test.config?.questionCount} questions
                                        • {test.config?.difficulty}
                                        {test.completedAt && ` • Score: ${test.score}%`}
                                    </p>
                                </div>
                                {!test.completedAt && (
                                    <button className="btn btn-primary btn-sm">
                                        <Play size={14} />
                                        Start
                                    </button>
                                )}
                            </Link>
                        ))}
                    </div>
                )}
            </div>

            {/* Create Test Modal */}
            {showCreateModal && (
                <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Create Test</h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => setShowCreateModal(false)}>×</button>
                        </div>
                        <form onSubmit={handleCreateTest}>
                            <div className="modal-body">
                                <div className="form-group">
                                    <label className="form-label">Test Title</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        placeholder="e.g., Physics Chapter 1 Test"
                                        value={config.title}
                                        onChange={e => setConfig({ ...config, title: e.target.value })}
                                        required
                                    />
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Subject (Optional)</label>
                                    <select
                                        className="form-input form-select"
                                        value={config.subjectId}
                                        onChange={e => setConfig({ ...config, subjectId: e.target.value, chapterId: '' })}
                                    >
                                        <option value="">All Subjects</option>
                                        {subjects.map(s => (
                                            <option key={s.id} value={s.id}>{s.name}</option>
                                        ))}
                                    </select>
                                </div>

                                {chapters.length > 0 && (
                                    <div className="form-group">
                                        <label className="form-label">Chapter (Optional)</label>
                                        <select
                                            className="form-input form-select"
                                            value={config.chapterId}
                                            onChange={e => setConfig({ ...config, chapterId: e.target.value })}
                                        >
                                            <option value="">All Chapters</option>
                                            {chapters.map(c => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div className="form-row">
                                    <div className="form-group">
                                        <label className="form-label">Questions</label>
                                        <select
                                            className="form-input form-select"
                                            value={config.questionCount}
                                            onChange={e => setConfig({ ...config, questionCount: parseInt(e.target.value) })}
                                        >
                                            {[5, 10, 15, 20, 25, 30].map(n => (
                                                <option key={n} value={n}>{n}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="form-group">
                                        <label className="form-label">Difficulty</label>
                                        <select
                                            className="form-input form-select"
                                            value={config.difficulty}
                                            onChange={e => setConfig({ ...config, difficulty: e.target.value })}
                                        >
                                            <option value="easy">Easy</option>
                                            <option value="medium">Medium</option>
                                            <option value="hard">Hard</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Question Types</label>
                                    <div className="type-options">
                                        {[
                                            { id: 'mcq', label: 'MCQ' },
                                            { id: 'subjective', label: 'Subjective' },
                                            { id: 'numerical', label: 'Numerical' },
                                            { id: 'case-based', label: 'Case Study' }
                                        ].map(type => (
                                            <button
                                                key={type.id}
                                                type="button"
                                                className={`type-btn ${config.types.includes(type.id) ? 'active' : ''}`}
                                                onClick={() => toggleType(type.id)}
                                            >
                                                {type.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Time Limit (minutes)</label>
                                    <input
                                        type="number"
                                        className="form-input"
                                        value={config.timeLimit}
                                        onChange={e => setConfig({ ...config, timeLimit: parseInt(e.target.value) })}
                                        min={5}
                                        max={180}
                                    />
                                </div>
                            </div>

                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowCreateModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={creating}>
                                    {creating ? 'Creating...' : 'Create Test'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default Tests;
