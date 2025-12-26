import { useState, useEffect } from 'react'
import { Plus, AlertTriangle, CheckCircle, Trash2, RotateCcw } from 'lucide-react'
import { getMistakes, createMistake, updateMistake, deleteMistake, markMistakeRevised } from '../services/db'
import './MistakeBook.css'

const CATEGORIES = [
    { id: 'conceptual', label: 'Conceptual', icon: '🧠', color: '#8b5cf6' },
    { id: 'calculation', label: 'Calculation', icon: '🔢', color: '#f59e0b' },
    { id: 'memory', label: 'Memory', icon: '📝', color: '#3b82f6' },
    { id: 'careless', label: 'Careless', icon: '⚡', color: '#ef4444' }
];

function MistakeBook() {
    const [mistakes, setMistakes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('all');
    const [showAddModal, setShowAddModal] = useState(false);
    const [newMistake, setNewMistake] = useState({
        questionText: '',
        correctAnswer: '',
        userAnswer: '',
        category: 'conceptual'
    });

    useEffect(() => {
        loadMistakes();
    }, []);

    async function loadMistakes() {
        try {
            const data = await getMistakes();
            setMistakes(data);
        } catch (error) {
            console.error('Failed to load mistakes:', error);
        } finally {
            setLoading(false);
        }
    }

    async function handleAddMistake(e) {
        e.preventDefault();
        if (!newMistake.questionText.trim()) return;

        await createMistake(newMistake);
        setShowAddModal(false);
        setNewMistake({ questionText: '', correctAnswer: '', userAnswer: '', category: 'conceptual' });
        loadMistakes();
    }

    async function handleMarkRevised(id) {
        await markMistakeRevised(id);
        loadMistakes();
    }

    async function handleDelete(id) {
        if (confirm('Delete this mistake?')) {
            await deleteMistake(id);
            loadMistakes();
        }
    }

    const filteredMistakes = filter === 'all'
        ? mistakes
        : mistakes.filter(m => m.category === filter);

    const getCategoryInfo = (categoryId) => {
        return CATEGORIES.find(c => c.id === categoryId) || CATEGORIES[0];
    };

    // Stats
    const stats = CATEGORIES.map(cat => ({
        ...cat,
        count: mistakes.filter(m => m.category === cat.id).length
    }));

    if (loading) {
        return (
            <div className="mistake-page">
                <div className="page-header">
                    <div className="page-header-content">
                        <h1 className="page-header-title">Mistake Book</h1>
                    </div>
                </div>
                <div className="page-content">
                    <div className="skeleton skeleton-card" style={{ height: '100px' }} />
                </div>
            </div>
        );
    }

    return (
        <div className="mistake-page">
            <div className="page-header">
                <div className="page-header-content">
                    <h1 className="page-header-title">Mistake Book</h1>
                    <p className="page-header-subtitle">{mistakes.length} mistakes tracked</p>
                </div>
                <div className="page-header-actions">
                    <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
                        <Plus size={18} />
                        Add
                    </button>
                </div>
            </div>

            <div className="page-content">
                {/* Stats */}
                <div className="mistake-stats">
                    {stats.map(stat => (
                        <button
                            key={stat.id}
                            className={`stat-btn ${filter === stat.id ? 'active' : ''}`}
                            onClick={() => setFilter(filter === stat.id ? 'all' : stat.id)}
                            style={{ '--stat-color': stat.color }}
                        >
                            <span className="stat-icon">{stat.icon}</span>
                            <span className="stat-count">{stat.count}</span>
                            <span className="stat-label">{stat.label}</span>
                        </button>
                    ))}
                </div>

                {/* Mistakes List */}
                {filteredMistakes.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-state-icon">✅</div>
                        <h3 className="empty-state-title">
                            {filter === 'all' ? 'No mistakes yet' : 'No mistakes in this category'}
                        </h3>
                        <p className="empty-state-text">
                            Mistakes from failed test questions will appear here automatically.
                        </p>
                        <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
                            <Plus size={18} />
                            Add Manually
                        </button>
                    </div>
                ) : (
                    <div className="mistakes-list">
                        {filteredMistakes.map(mistake => {
                            const category = getCategoryInfo(mistake.category);
                            return (
                                <div key={mistake.id} className="mistake-card card">
                                    <div className="mistake-header">
                                        <span
                                            className="mistake-category"
                                            style={{ background: category.color + '20', color: category.color }}
                                        >
                                            {category.icon} {category.label}
                                        </span>
                                        <span className="mistake-revisions">
                                            {mistake.revisionCount || 0} revisions
                                        </span>
                                    </div>

                                    <div className="mistake-question">
                                        <AlertTriangle size={16} />
                                        <p>{mistake.questionText}</p>
                                    </div>

                                    <div className="mistake-answers">
                                        <div className="answer wrong">
                                            <span>Your answer:</span>
                                            <p>{mistake.userAnswer || '(blank)'}</p>
                                        </div>
                                        <div className="answer correct">
                                            <span>Correct:</span>
                                            <p>{mistake.correctAnswer}</p>
                                        </div>
                                    </div>

                                    <div className="mistake-actions">
                                        <button
                                            className="btn btn-sm btn-secondary"
                                            onClick={() => handleMarkRevised(mistake.id)}
                                        >
                                            <RotateCcw size={14} />
                                            Mark Revised
                                        </button>
                                        <button
                                            className="btn btn-sm btn-ghost"
                                            onClick={() => handleDelete(mistake.id)}
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Add Modal */}
            {showAddModal && (
                <div className="modal-overlay" onClick={() => setShowAddModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Add Mistake</h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => setShowAddModal(false)}>×</button>
                        </div>
                        <form onSubmit={handleAddMistake}>
                            <div className="modal-body">
                                <div className="form-group">
                                    <label className="form-label">Question / Topic</label>
                                    <textarea
                                        className="form-input form-textarea"
                                        placeholder="What did you get wrong?"
                                        value={newMistake.questionText}
                                        onChange={e => setNewMistake({ ...newMistake, questionText: e.target.value })}
                                        required
                                    />
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Your Answer</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        placeholder="What you answered"
                                        value={newMistake.userAnswer}
                                        onChange={e => setNewMistake({ ...newMistake, userAnswer: e.target.value })}
                                    />
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Correct Answer</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        placeholder="The right answer"
                                        value={newMistake.correctAnswer}
                                        onChange={e => setNewMistake({ ...newMistake, correctAnswer: e.target.value })}
                                        required
                                    />
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Category</label>
                                    <div className="category-options">
                                        {CATEGORIES.map(cat => (
                                            <button
                                                key={cat.id}
                                                type="button"
                                                className={`category-btn ${newMistake.category === cat.id ? 'active' : ''}`}
                                                onClick={() => setNewMistake({ ...newMistake, category: cat.id })}
                                                style={{ '--cat-color': cat.color }}
                                            >
                                                {cat.icon} {cat.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary">
                                    Add Mistake
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default MistakeBook;
