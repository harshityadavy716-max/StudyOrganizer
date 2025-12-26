import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, MoreVertical, Trash2, Edit2, ChevronRight } from 'lucide-react'
import { getSubjects, createSubject, updateSubject, deleteSubject, getChapters } from '../services/db'
import './Subjects.css'

// Subject colors
const SUBJECT_COLORS = [
    '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#22c55e',
    '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6',
    '#a855f7', '#d946ef', '#ec4899', '#f43f5e'
];

// Subject icons
const SUBJECT_ICONS = [
    '📚', '📖', '📝', '🔬', '🧪', '🧬', '⚛️', '🔢', '📐', '🌍',
    '🌐', '💻', '🎨', '🎵', '📊', '💼', '⚖️', '🏛️', '🗣️', '📜'
];

function Subjects() {
    const navigate = useNavigate();
    const [subjects, setSubjects] = useState([]);
    const [chapterCounts, setChapterCounts] = useState({});
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [editingSubject, setEditingSubject] = useState(null);
    const [formData, setFormData] = useState({ name: '', color: SUBJECT_COLORS[0], icon: '📚' });
    const [menuOpen, setMenuOpen] = useState(null);

    useEffect(() => {
        loadSubjects();
    }, []);

    async function loadSubjects() {
        try {
            const data = await getSubjects();
            setSubjects(data);

            // Load chapter counts for each subject
            const counts = {};
            for (const subject of data) {
                const chapters = await getChapters(subject.id);
                counts[subject.id] = chapters.length;
            }
            setChapterCounts(counts);
        } catch (error) {
            console.error('Failed to load subjects:', error);
        } finally {
            setLoading(false);
        }
    }

    function openCreateModal() {
        setEditingSubject(null);
        setFormData({ name: '', color: SUBJECT_COLORS[0], icon: '📚' });
        setShowModal(true);
    }

    function openEditModal(subject) {
        setEditingSubject(subject);
        setFormData({ name: subject.name, color: subject.color, icon: subject.icon });
        setShowModal(true);
        setMenuOpen(null);
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (!formData.name.trim()) return;

        try {
            if (editingSubject) {
                await updateSubject(editingSubject.id, formData);
            } else {
                await createSubject(formData);
            }
            setShowModal(false);
            loadSubjects();
        } catch (error) {
            console.error('Failed to save subject:', error);
        }
    }

    async function handleDelete(subject) {
        if (confirm(`Delete "${subject.name}" and all its chapters?`)) {
            try {
                await deleteSubject(subject.id);
                loadSubjects();
            } catch (error) {
                console.error('Failed to delete subject:', error);
            }
        }
        setMenuOpen(null);
    }

    if (loading) {
        return (
            <div className="subjects-page">
                <div className="page-header">
                    <div className="page-header-content">
                        <h1 className="page-header-title">Subjects</h1>
                    </div>
                </div>
                <div className="page-content">
                    <div className="subjects-skeleton">
                        {[1, 2, 3].map(i => (
                            <div key={i} className="skeleton skeleton-card" style={{ height: '80px' }} />
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="subjects-page">
            {/* Header */}
            <div className="page-header">
                <div className="page-header-content">
                    <h1 className="page-header-title">Subjects</h1>
                    <p className="page-header-subtitle">{subjects.length} subjects</p>
                </div>
                <div className="page-header-actions">
                    <button className="btn btn-primary" onClick={openCreateModal}>
                        <Plus size={18} />
                        Add
                    </button>
                </div>
            </div>

            {/* Content */}
            <div className="page-content">
                {subjects.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-state-icon">📚</div>
                        <h3 className="empty-state-title">No subjects yet</h3>
                        <p className="empty-state-text">
                            Create subjects to organize your study materials by course or topic.
                        </p>
                        <button className="btn btn-primary" onClick={openCreateModal}>
                            <Plus size={18} />
                            Create Subject
                        </button>
                    </div>
                ) : (
                    <div className="subjects-list">
                        {subjects.map(subject => (
                            <div
                                key={subject.id}
                                className="subject-item card"
                                style={{ '--subject-color': subject.color }}
                            >
                                <Link to={`/subject/${subject.id}`} className="subject-link">
                                    <div className="subject-icon-large">{subject.icon}</div>
                                    <div className="subject-info">
                                        <h3 className="subject-title">{subject.name}</h3>
                                        <p className="subject-meta">
                                            {chapterCounts[subject.id] || 0} chapters
                                        </p>
                                    </div>
                                    <ChevronRight size={20} className="subject-arrow" />
                                </Link>

                                <div className="subject-menu">
                                    <button
                                        className="btn btn-icon btn-ghost"
                                        onClick={() => setMenuOpen(menuOpen === subject.id ? null : subject.id)}
                                    >
                                        <MoreVertical size={18} />
                                    </button>

                                    {menuOpen === subject.id && (
                                        <div className="dropdown-menu">
                                            <button onClick={() => openEditModal(subject)}>
                                                <Edit2 size={16} />
                                                Edit
                                            </button>
                                            <button className="danger" onClick={() => handleDelete(subject)}>
                                                <Trash2 size={16} />
                                                Delete
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Create/Edit Modal */}
            {showModal && (
                <div className="modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">
                                {editingSubject ? 'Edit Subject' : 'New Subject'}
                            </h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => setShowModal(false)}>
                                ×
                            </button>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="modal-body">
                                <div className="form-group">
                                    <label className="form-label">Subject Name</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        placeholder="e.g., Physics, Mathematics"
                                        value={formData.name}
                                        onChange={e => setFormData({ ...formData, name: e.target.value })}
                                        autoFocus
                                        required
                                    />
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Icon</label>
                                    <div className="icon-picker">
                                        {SUBJECT_ICONS.map(icon => (
                                            <button
                                                key={icon}
                                                type="button"
                                                className={`icon-option ${formData.icon === icon ? 'selected' : ''}`}
                                                onClick={() => setFormData({ ...formData, icon })}
                                            >
                                                {icon}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Color</label>
                                    <div className="color-picker">
                                        {SUBJECT_COLORS.map(color => (
                                            <button
                                                key={color}
                                                type="button"
                                                className={`color-option ${formData.color === color ? 'selected' : ''}`}
                                                style={{ background: color }}
                                                onClick={() => setFormData({ ...formData, color })}
                                            />
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary">
                                    {editingSubject ? 'Save Changes' : 'Create Subject'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default Subjects;
