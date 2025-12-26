import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
    ArrowLeft, Plus, Play, FileText, PenLine, Image, Link as LinkIcon,
    MoreVertical, Trash2, Edit2, Star, Upload, Video, ChevronRight, Film, Zap
} from 'lucide-react'
import {
    getSubject, getChapters, getChapter, createChapter, updateChapter, deleteChapter,
    getResources, createResource, updateResource, deleteResource,
    updateResourceBlob, getResourceBlob
} from '../services/db'
import { isM2TSFile, transmuxToMP4, getVideoDuration as getFFmpegVideoDuration } from '../services/ffmpeg'
import { queueConversion } from '../services/conversionQueue'
import './Chapter.css'

function Chapter() {
    const { subjectId, chapterId } = useParams();
    const navigate = useNavigate();

    // Separate refs for each file type to avoid race condition
    const videoInputRef = useRef(null);
    const pdfInputRef = useRef(null);
    const imageInputRef = useRef(null);

    const [subject, setSubject] = useState(null);
    const [chapters, setChapters] = useState([]);
    const [currentChapter, setCurrentChapter] = useState(null);
    const [resources, setResources] = useState([]);
    const [loading, setLoading] = useState(true);

    // Modal states
    const [showChapterModal, setShowChapterModal] = useState(false);
    const [showResourceModal, setShowResourceModal] = useState(false);
    const [showLinkModal, setShowLinkModal] = useState(false);
    const [showStreamModal, setShowStreamModal] = useState(false);
    const [editingChapter, setEditingChapter] = useState(null);
    const [chapterName, setChapterName] = useState('');

    // Upload states
    const [uploadType, setUploadType] = useState(null);
    const [menuOpen, setMenuOpen] = useState(null);
    const [isConverting, setIsConverting] = useState(false);
    const [convertProgress, setConvertProgress] = useState(0);

    // Format choice modal for M2TS files
    const [showFormatChoiceModal, setShowFormatChoiceModal] = useState(false);
    const [pendingM2TSFile, setPendingM2TSFile] = useState(null);
    const [pendingVideoTitle, setPendingVideoTitle] = useState(''); // For renaming

    // Link and stream form states
    const [linkTitle, setLinkTitle] = useState('');
    const [linkUrl, setLinkUrl] = useState('');
    const [streamTitle, setStreamTitle] = useState('');
    const [streamUrl, setStreamUrl] = useState('');

    // Rename modal state
    const [showRenameModal, setShowRenameModal] = useState(false);
    const [renamingResource, setRenamingResource] = useState(null);
    const [newResourceTitle, setNewResourceTitle] = useState('');

    useEffect(() => {
        loadData();
    }, [subjectId, chapterId]);

    async function loadData() {
        try {
            if (chapterId) {
                // Load chapter resources
                const resourcesData = await getResources(parseInt(chapterId));
                setResources(resourcesData);
                console.log('Loaded resources:', resourcesData.length);

                // Get the chapter to find its subjectId
                const chapterData = await getChapter(parseInt(chapterId));
                if (chapterData) {
                    setCurrentChapter(chapterData);

                    // Load subject and all chapters for this subject
                    const subjectData = await getSubject(chapterData.subjectId);
                    setSubject(subjectData);
                    const chaptersData = await getChapters(chapterData.subjectId);
                    setChapters(chaptersData);
                }
            } else if (subjectId) {
                // Subject view (no chapter selected) - show chapters list
                const subjectData = await getSubject(parseInt(subjectId));
                setSubject(subjectData);
                const chaptersData = await getChapters(parseInt(subjectId));
                setChapters(chaptersData);
            }
        } catch (error) {
            console.error('Failed to load data:', error);
        } finally {
            setLoading(false);
        }
    }

    // Chapter CRUD
    async function handleCreateChapter(e) {
        e.preventDefault();
        if (!chapterName.trim()) return;

        try {
            if (editingChapter) {
                await updateChapter(editingChapter.id, { name: chapterName });
            } else {
                await createChapter({ subjectId: parseInt(subjectId), name: chapterName });
            }
            setShowChapterModal(false);
            setChapterName('');
            setEditingChapter(null);
            loadData();
        } catch (error) {
            console.error('Failed to save chapter:', error);
        }
    }

    async function handleDeleteChapter(chapter) {
        if (confirm(`Delete "${chapter.name}" and all its resources?`)) {
            await deleteChapter(chapter.id);
            loadData();
        }
        setMenuOpen(null);
    }

    // Rename resource handlers
    function openRenameModal(resource) {
        setRenamingResource(resource);
        setNewResourceTitle(resource.title);
        setShowRenameModal(true);
        setMenuOpen(null);
    }

    async function handleRenameResource(e) {
        e.preventDefault();
        if (!renamingResource || !newResourceTitle.trim()) return;

        try {
            await updateResource(renamingResource.id, { title: newResourceTitle.trim() });
            setShowRenameModal(false);
            setRenamingResource(null);
            setNewResourceTitle('');
            loadData();
        } catch (error) {
            console.error('Failed to rename resource:', error);
            alert('Failed to rename resource');
        }
    }

    async function handleDeleteResource(resource) {
        if (confirm(`Delete "${resource.title}"?`)) {
            try {
                await deleteResource(resource.id);
                loadData();
            } catch (error) {
                console.error('Failed to delete resource:', error);
                alert('Failed to delete resource');
            }
        }
        setMenuOpen(null);
    }

    async function handleToggleStar(resource) {
        try {
            await updateResource(resource.id, { starred: !resource.starred });
            loadData();
        } catch (error) {
            console.error('Failed to toggle star:', error);
        }
    }

    // Resource handling - use separate click handlers for each type
    function handleVideoUploadClick() {
        videoInputRef.current?.click();
    }

    function handlePDFUploadClick() {
        pdfInputRef.current?.click();
    }

    function handleImageUploadClick() {
        imageInputRef.current?.click();
    }

    async function handleVideoFileSelect(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = '';
        setShowResourceModal(false);

        try {
            await handleVideoUpload(file);
        } catch (error) {
            console.error('Video upload failed:', error);
            alert(error.message);
        }
    }

    async function handlePDFFileSelect(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = '';
        setShowResourceModal(false);

        try {
            await handlePDFUpload(file);
        } catch (error) {
            console.error('PDF upload failed:', error);
            alert(error.message);
        }
    }

    async function handleImageFileSelect(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = '';
        setShowResourceModal(false);

        try {
            await handleImageUpload(file);
        } catch (error) {
            console.error('Image upload failed:', error);
            alert(error.message);
        }
    }

    async function handleVideoUpload(file) {
        const fileName = file.name.toLowerCase();
        const isM2TS = fileName.endsWith('.m2ts') || fileName.endsWith('.mts');
        const isMP4 = fileName.endsWith('.mp4');
        const isWebM = fileName.endsWith('.webm');

        // Validate file type
        if (!isM2TS && !isMP4 && !isWebM) {
            throw new Error('Supported formats: MP4, WEBM, M2TS/MTS');
        }

        // For M2TS files, show format choice modal with rename option
        if (isM2TS) {
            setPendingM2TSFile(file);
            // Set default title from filename (without extension)
            const defaultTitle = file.name.replace(/\.(m2ts|mts)$/i, '');
            setPendingVideoTitle(defaultTitle);
            setShowFormatChoiceModal(true);
            return;
        }

        // For MP4/WebM, save directly with filename as title
        const title = file.name.replace(/\.(mp4|webm)$/i, '');
        await saveVideoAsFormat(file, isMP4 ? 'mp4' : 'webm', title);
    }

    // Handle saving M2TS as M2TS (uses mpegts.js for playback)
    async function handleSaveAsM2TS() {
        if (!pendingM2TSFile) return;
        const file = pendingM2TSFile;
        const videoTitle = pendingVideoTitle.trim() || file.name.replace(/\.(m2ts|mts)$/i, '');

        setPendingM2TSFile(null);
        setPendingVideoTitle('');
        setShowFormatChoiceModal(false);

        // Create resource with M2TS format - will be played using mpegts.js
        const resource = await createResource({
            chapterId: parseInt(chapterId),
            type: 'video',
            title: videoTitle,
            metadata: {
                duration: 0,
                lastPosition: 0,
                watchedPercent: 0,
                originalName: file.name,
                fileFormat: 'm2ts',
                wasConverted: false
            }
        }, file);

        console.log('M2TS video resource created:', resource);
        await loadData();
    }

    // Handle converting M2TS to MP4 (background conversion)
    async function handleConvertToMP4() {
        if (!pendingM2TSFile) return;
        const file = pendingM2TSFile;
        const videoTitle = pendingVideoTitle.trim() || file.name.replace(/\.(m2ts|mts)$/i, '');

        setPendingM2TSFile(null);
        setPendingVideoTitle('');
        setShowFormatChoiceModal(false);

        // Create resource placeholder (will be updated when conversion completes)
        const resource = await createResource({
            chapterId: parseInt(chapterId),
            type: 'video',
            title: videoTitle,
            metadata: {
                duration: 0,
                lastPosition: 0,
                watchedPercent: 0,
                originalName: file.name,
                fileFormat: 'converting',
                wasConverted: true
            }
        });

        // Queue the conversion
        await queueConversion(file, resource.id, parseInt(chapterId));

        console.log('M2TS video queued for conversion:', resource);
        await loadData();
    }

    // Save video directly (for MP4/WebM)
    async function saveVideoAsFormat(file, format, title = null) {
        let duration = 0;
        const videoTitle = title || file.name.replace(/\.(mp4|webm)$/i, '');

        // Get duration using HTML5
        try {
            duration = await getVideoDuration(file);
        } catch (e) {
            console.log('Could not get duration:', e);
        }

        // Create resource
        const resource = await createResource({
            chapterId: parseInt(chapterId),
            type: 'video',
            title: videoTitle,
            metadata: {
                duration,
                lastPosition: 0,
                watchedPercent: 0,
                originalName: file.name,
                fileFormat: format,
                wasConverted: false
            }
        }, file);

        console.log('Video resource created:', resource);
        await loadData();
    }


    // Helper function to get video duration
    async function getVideoDuration(blob) {
        return new Promise((resolve, reject) => {
            const video = document.createElement('video');
            video.preload = 'metadata';

            video.onloadedmetadata = () => {
                URL.revokeObjectURL(video.src);
                resolve(video.duration);
            };

            video.onerror = () => {
                URL.revokeObjectURL(video.src);
                // For m2ts files that can't be read by HTML5, set duration to 0
                resolve(0);
            };

            video.src = URL.createObjectURL(blob);
        });
    }

    async function handlePDFUpload(file) {
        if (!file.name.toLowerCase().endsWith('.pdf')) {
            throw new Error('Only PDF files are supported.');
        }

        const resource = await createResource({
            chapterId: parseInt(chapterId),
            type: 'pdf',
            title: file.name.replace(/\.pdf$/i, ''),
            metadata: {
                totalPages: 0, // Will be set when opened
                lastPage: 1,
                readPages: []
            }
        }, file);

        console.log('PDF resource created:', resource);
        await loadData();
    }

    async function handleImageUpload(file) {
        if (!file.type.startsWith('image/')) {
            throw new Error('Only image files are supported.');
        }

        const resource = await createResource({
            chapterId: parseInt(chapterId),
            type: 'image',
            title: file.name,
            metadata: {}
        }, file);

        console.log('Image resource created:', resource);
        await loadData();
    }

    async function handleCreateNote() {
        const title = prompt('Note title:');
        if (!title?.trim()) return;

        const resource = await createResource({
            chapterId: parseInt(chapterId),
            type: 'note',
            title,
            content: '',
            metadata: { format: 'markdown' }
        });

        navigate(`/notes/${resource.id}`);
    }

    async function handleToggleStar(resource) {
        await updateResource(resource.id, { starred: !resource.starred });
        loadData();
    }

    async function handleDeleteResource(resource) {
        if (confirm(`Delete "${resource.title}"?`)) {
            await deleteResource(resource.id);
            loadData();
        }
        setMenuOpen(null);
    }

    async function handleAddLink(e) {
        e.preventDefault();
        if (!linkTitle.trim() || !linkUrl.trim()) return;

        try {
            console.log('Creating link resource:', { chapterId, linkTitle, linkUrl });
            const resource = await createResource({
                chapterId: parseInt(chapterId),
                type: 'link',
                title: linkTitle,
                metadata: {
                    url: linkUrl
                }
            });
            console.log('Link resource created:', resource);

            setShowLinkModal(false);
            setLinkTitle('');
            setLinkUrl('');
            await loadData();
            console.log('Data reloaded after link creation');
        } catch (error) {
            console.error('Failed to create link:', error);
            alert('Failed to add link: ' + error.message);
        }
    }

    async function handleAddStream(e) {
        e.preventDefault();
        if (!streamTitle.trim() || !streamUrl.trim()) return;

        try {
            console.log('Creating stream resource:', { chapterId, streamTitle, streamUrl });
            const resource = await createResource({
                chapterId: parseInt(chapterId),
                type: 'stream',
                title: streamTitle,
                metadata: {
                    streamUrl: streamUrl
                }
            });
            console.log('Stream resource created:', resource);

            setShowStreamModal(false);
            setStreamTitle('');
            setStreamUrl('');
            await loadData();
            console.log('Data reloaded after stream creation');
        } catch (error) {
            console.error('Failed to create stream:', error);
            alert('Failed to add stream: ' + error.message);
        }
    }

    const getResourceIcon = (type) => {
        switch (type) {
            case 'video': return Play;
            case 'pdf': return FileText;
            case 'note': return PenLine;
            case 'image': return Image;
            case 'link': return LinkIcon;
            case 'stream': return Play;
            default: return FileText;
        }
    };

    const getResourceLink = (resource) => {
        switch (resource.type) {
            case 'video': return `/video/${resource.id}`;
            case 'pdf': return `/pdf/${resource.id}`;
            case 'note': return `/notes/${resource.id}`;
            case 'image': return `/image/${resource.id}`;
            case 'link': return resource.metadata?.url || '#';
            case 'stream': return `/stream/${resource.id}`;
            default: return '#';
        }
    };

    if (loading) {
        return <div className="page-content"><div className="skeleton skeleton-card" /></div>;
    }

    // View: Chapter list (no chapterId)
    if (subjectId && !chapterId) {
        return (
            <div className="chapter-page">
                <div className="page-header">
                    <Link to="/subjects" className="page-header-back">
                        <ArrowLeft size={20} />
                    </Link>
                    <div className="page-header-content">
                        <h1 className="page-header-title">{subject?.name || 'Subject'}</h1>
                        <p className="page-header-subtitle">{chapters.length} chapters</p>
                    </div>
                    <div className="page-header-actions">
                        <button className="btn btn-primary" onClick={() => { setEditingChapter(null); setChapterName(''); setShowChapterModal(true); }}>
                            <Plus size={18} />
                            Add
                        </button>
                    </div>
                </div>

                <div className="page-content">
                    {chapters.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-state-icon">📖</div>
                            <h3 className="empty-state-title">No chapters yet</h3>
                            <p className="empty-state-text">Add chapters to organize your study materials.</p>
                            <button className="btn btn-primary" onClick={() => setShowChapterModal(true)}>
                                <Plus size={18} /> Add Chapter
                            </button>
                        </div>
                    ) : (
                        <div className="chapters-list">
                            {chapters.map((chapter, index) => (
                                <div key={chapter.id} className="chapter-item card">
                                    <Link to={`/chapter/${chapter.id}`} className="chapter-link">
                                        <div className="chapter-number">{index + 1}</div>
                                        <div className="chapter-info">
                                            <h3 className="chapter-title">{chapter.name}</h3>
                                            <div className="chapter-progress">
                                                <div className="progress-bar" style={{ width: '80px' }}>
                                                    <div className="progress-bar-fill" style={{ width: `${chapter.completionPercent || 0}%` }} />
                                                </div>
                                                <span>{chapter.completionPercent || 0}%</span>
                                            </div>
                                        </div>
                                        <ChevronRight size={20} className="chapter-arrow" />
                                    </Link>

                                    <div className="chapter-menu">
                                        <button className="btn btn-icon btn-ghost" onClick={() => setMenuOpen(menuOpen === chapter.id ? null : chapter.id)}>
                                            <MoreVertical size={18} />
                                        </button>
                                        {menuOpen === chapter.id && (
                                            <div className="dropdown-menu">
                                                <button onClick={() => { setEditingChapter(chapter); setChapterName(chapter.name); setShowChapterModal(true); setMenuOpen(null); }}>
                                                    <Edit2 size={16} /> Edit
                                                </button>
                                                <button className="danger" onClick={() => handleDeleteChapter(chapter)}>
                                                    <Trash2 size={16} /> Delete
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Chapter Modal */}
                {showChapterModal && (
                    <div className="modal-overlay" onClick={() => setShowChapterModal(false)}>
                        <div className="modal" onClick={e => e.stopPropagation()}>
                            <div className="modal-header">
                                <h2 className="modal-title">{editingChapter ? 'Edit Chapter' : 'New Chapter'}</h2>
                                <button className="btn btn-icon btn-ghost" onClick={() => setShowChapterModal(false)}>×</button>
                            </div>
                            <form onSubmit={handleCreateChapter}>
                                <div className="modal-body">
                                    <div className="form-group">
                                        <label className="form-label">Chapter Name</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            placeholder="e.g., Chapter 1: Introduction"
                                            value={chapterName}
                                            onChange={e => setChapterName(e.target.value)}
                                            autoFocus
                                            required
                                        />
                                    </div>
                                </div>
                                <div className="modal-footer">
                                    <button type="button" className="btn btn-secondary" onClick={() => setShowChapterModal(false)}>Cancel</button>
                                    <button type="submit" className="btn btn-primary">{editingChapter ? 'Save' : 'Create'}</button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Conversion Progress Overlay */}
                {isConverting && (
                    <div className="conversion-overlay">
                        <div className="conversion-modal">
                            <div className="conversion-icon">⚙️</div>
                            <h3>Converting M2TS to MP4...</h3>
                            <p>Optimizing video for smooth playback</p>
                            <div className="progress-bar" style={{ width: '200px', height: '8px', marginTop: '16px' }}>
                                <div className="progress-bar-fill" style={{ width: `${convertProgress}%` }} />
                            </div>
                            <span>{convertProgress}%</span>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    // View: Resources list (with chapterId)
    return (
        <div className="chapter-page">
            <div className="page-header">
                <Link to={`/subject/${currentChapter?.subjectId || subjectId}`} className="page-header-back">
                    <ArrowLeft size={20} />
                </Link>
                <div className="page-header-content">
                    <h1 className="page-header-title">{currentChapter?.name || 'Chapter'}</h1>
                    <p className="page-header-subtitle">{resources.length} resources</p>
                </div>
                <div className="page-header-actions">
                    <button className="btn btn-primary" onClick={() => setShowResourceModal(true)}>
                        <Plus size={18} />
                        Add
                    </button>
                </div>
            </div>

            <div className="page-content">
                {resources.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-state-icon">📁</div>
                        <h3 className="empty-state-title">No resources yet</h3>
                        <p className="empty-state-text">Add videos, PDFs, notes, or images to this chapter.</p>
                        <button className="btn btn-primary" onClick={() => setShowResourceModal(true)}>
                            <Plus size={18} /> Add Resource
                        </button>
                    </div>
                ) : (
                    <div className="resources-list">
                        {resources.map(resource => {
                            const Icon = getResourceIcon(resource.type);
                            return (
                                <div key={resource.id} className="resource-item card">
                                    <Link to={getResourceLink(resource)} className="resource-link">
                                        <div className={`resource-icon ${resource.type}`}>
                                            <Icon size={20} />
                                        </div>
                                        <div className="resource-info">
                                            <h3 className="resource-title truncate">{resource.title}</h3>
                                            <p className="resource-meta">
                                                {resource.type === 'video' && `${resource.metadata?.watchedPercent || 0}% watched`}
                                                {resource.type === 'pdf' && `Page ${resource.metadata?.lastPage || 1}`}
                                                {resource.type === 'note' && 'Note'}
                                                {resource.type === 'image' && 'Image'}
                                            </p>
                                        </div>
                                        {resource.type === 'video' && (
                                            <div className="resource-progress">
                                                <div className="progress-bar" style={{ width: '60px' }}>
                                                    <div className="progress-bar-fill" style={{ width: `${resource.metadata?.watchedPercent || 0}%` }} />
                                                </div>
                                            </div>
                                        )}
                                    </Link>

                                    <div className="resource-actions">
                                        <button
                                            className={`btn btn-icon btn-ghost ${resource.starred ? 'starred' : ''}`}
                                            onClick={() => handleToggleStar(resource)}
                                        >
                                            <Star size={18} fill={resource.starred ? 'currentColor' : 'none'} />
                                        </button>
                                        <button className="btn btn-icon btn-ghost" onClick={() => setMenuOpen(menuOpen === resource.id ? null : resource.id)}>
                                            <MoreVertical size={18} />
                                        </button>
                                        {menuOpen === resource.id && (
                                            <div className="dropdown-menu">
                                                <button onClick={() => openRenameModal(resource)}>
                                                    <Edit2 size={16} /> Rename
                                                </button>
                                                <button className="danger" onClick={() => handleDeleteResource(resource)}>
                                                    <Trash2 size={16} /> Delete
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Hidden file inputs - separate for each type */}
            <input
                ref={videoInputRef}
                type="file"
                accept=".m2ts,.mts,.mp4,video/mp4,video/*"
                onChange={handleVideoFileSelect}
                style={{ display: 'none' }}
            />
            <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf,application/pdf"
                onChange={handlePDFFileSelect}
                style={{ display: 'none' }}
            />
            <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFileSelect}
                style={{ display: 'none' }}
            />

            {/* Add Resource Modal */}
            {showResourceModal && (
                <div className="modal-overlay" onClick={() => setShowResourceModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Add Resource</h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => setShowResourceModal(false)}>×</button>
                        </div>
                        <div className="modal-body">
                            <div className="resource-options">
                                <button className="resource-option" onClick={handleVideoUploadClick}>
                                    <div className="option-icon video"><Video size={24} /></div>
                                    <div className="option-info">
                                        <h3>Video</h3>
                                        <p>.m2ts & .mp4 supported</p>
                                    </div>
                                </button>
                                <button className="resource-option" onClick={handlePDFUploadClick}>
                                    <div className="option-icon pdf"><FileText size={24} /></div>
                                    <div className="option-info">
                                        <h3>PDF</h3>
                                        <p>Documents & books</p>
                                    </div>
                                </button>
                                <button className="resource-option" onClick={handleCreateNote}>
                                    <div className="option-icon note"><PenLine size={24} /></div>
                                    <div className="option-info">
                                        <h3>Note</h3>
                                        <p>Markdown notes</p>
                                    </div>
                                </button>
                                <button className="resource-option" onClick={handleImageUploadClick}>
                                    <div className="option-icon image"><Image size={24} /></div>
                                    <div className="option-info">
                                        <h3>Image</h3>
                                        <p>Diagrams & photos</p>
                                    </div>
                                </button>
                                <button className="resource-option" onClick={() => { setShowResourceModal(false); setShowLinkModal(true); }}>
                                    <div className="option-icon link"><LinkIcon size={24} /></div>
                                    <div className="option-info">
                                        <h3>Link</h3>
                                        <p>External websites</p>
                                    </div>
                                </button>
                                <button className="resource-option" onClick={() => { setShowResourceModal(false); setShowStreamModal(true); }}>
                                    <div className="option-icon stream"><Play size={24} /></div>
                                    <div className="option-info">
                                        <h3>Video Stream</h3>
                                        <p>Play from URL</p>
                                    </div>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Add Link Modal */}
            {showLinkModal && (
                <div className="modal-overlay" onClick={() => setShowLinkModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Add Link</h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => setShowLinkModal(false)}>×</button>
                        </div>
                        <form onSubmit={handleAddLink}>
                            <div className="modal-body">
                                <div className="form-group">
                                    <label className="form-label">Title</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        placeholder="Link title"
                                        value={linkTitle}
                                        onChange={e => setLinkTitle(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="form-group">
                                    <label className="form-label">URL</label>
                                    <input
                                        type="url"
                                        className="form-input"
                                        placeholder="https://example.com"
                                        value={linkUrl}
                                        onChange={e => setLinkUrl(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>
                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowLinkModal(false)}>Cancel</button>
                                <button type="submit" className="btn btn-primary">Add Link</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Add Stream Modal */}
            {showStreamModal && (
                <div className="modal-overlay" onClick={() => setShowStreamModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Add Video Stream</h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => setShowStreamModal(false)}>×</button>
                        </div>
                        <form onSubmit={handleAddStream}>
                            <div className="modal-body">
                                <div className="form-group">
                                    <label className="form-label">Title</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        placeholder="Video title"
                                        value={streamTitle}
                                        onChange={e => setStreamTitle(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Video URL</label>
                                    <input
                                        type="url"
                                        className="form-input"
                                        placeholder="https://example.com/video.mp4"
                                        value={streamUrl}
                                        onChange={e => setStreamUrl(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>
                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowStreamModal(false)}>Cancel</button>
                                <button type="submit" className="btn btn-primary">Add Stream</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* M2TS Convert Modal - Rename and auto-convert */}
            {showFormatChoiceModal && (
                <div className="modal-overlay" onClick={() => { setShowFormatChoiceModal(false); setPendingM2TSFile(null); setPendingVideoTitle(''); }}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Convert M2TS Video</h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => { setShowFormatChoiceModal(false); setPendingM2TSFile(null); setPendingVideoTitle(''); }}>×</button>
                        </div>
                        <form onSubmit={(e) => { e.preventDefault(); handleConvertToMP4(); }}>
                            <div className="modal-body">
                                <p style={{ marginBottom: 'var(--space-4)', color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                                    M2TS file detected. It will be converted to MP4 for playback.
                                </p>
                                <div className="form-group">
                                    <label className="form-label">Video Title</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        value={pendingVideoTitle}
                                        onChange={e => setPendingVideoTitle(e.target.value)}
                                        placeholder="Enter video title"
                                        autoFocus
                                    />
                                </div>
                            </div>
                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => { setShowFormatChoiceModal(false); setPendingM2TSFile(null); setPendingVideoTitle(''); }}>Cancel</button>
                                <button type="submit" className="btn btn-primary">
                                    <Zap size={16} /> Convert to MP4
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Rename Resource Modal */}
            {showRenameModal && (
                <div className="modal-overlay" onClick={() => { setShowRenameModal(false); setRenamingResource(null); }}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Rename Resource</h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => { setShowRenameModal(false); setRenamingResource(null); }}>×</button>
                        </div>
                        <form onSubmit={handleRenameResource}>
                            <div className="modal-body">
                                <div className="form-group">
                                    <label className="form-label">New Title</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        value={newResourceTitle}
                                        onChange={e => setNewResourceTitle(e.target.value)}
                                        placeholder="Enter new title"
                                        autoFocus
                                        required
                                    />
                                </div>
                            </div>
                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => { setShowRenameModal(false); setRenamingResource(null); }}>Cancel</button>
                                <button type="submit" className="btn btn-primary">Save</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Hidden File Inputs */}
            <input
                ref={videoInputRef}
                type="file"
                accept=".m2ts,.mts,.mp4,.webm,video/mp4,video/webm"
                style={{ display: 'none' }}
                onChange={handleVideoFileSelect}
            />
            <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf,application/pdf"
                style={{ display: 'none' }}
                onChange={handlePDFFileSelect}
            />
            <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleImageFileSelect}
            />
        </div>
    );
}

export default Chapter;
