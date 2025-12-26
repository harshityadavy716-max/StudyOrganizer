import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    Download, Pause, Play, Trash2, RotateCcw, FolderOpen,
    CheckCircle, XCircle, Clock, HardDrive, RefreshCw, Zap
} from 'lucide-react'
import {
    getDownloads, deleteDownload, getDownloadStats,
    pauseDownload, cancelDownload, retryDownload,
    DownloadStatus, formatBytes, formatSpeed, formatETA
} from '../services/download'
import {
    getConversions, cancelConversion, retryConversion, deleteConversion,
    ConversionStatus, getConversionStats
} from '../services/conversionQueue'
import { getSubjects, getChapters } from '../services/db'
import './Downloads.css'

function Downloads() {
    const navigate = useNavigate();
    const [downloads, setDownloads] = useState([]);
    const [conversions, setConversions] = useState([]);
    const [stats, setStats] = useState({ total: 0, completed: 0, inProgress: 0, totalStorageUsed: 0 });
    const [conversionStats, setConversionStats] = useState({ pending: 0, converting: 0, completed: 0 });
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('downloads'); // 'downloads' or 'conversions'
    const [showMoveModal, setShowMoveModal] = useState(false);
    const [selectedDownload, setSelectedDownload] = useState(null);
    const [subjects, setSubjects] = useState([]);
    const [chapters, setChapters] = useState([]);
    const [selectedSubject, setSelectedSubject] = useState(null);
    const [selectedChapter, setSelectedChapter] = useState(null);

    useEffect(() => {
        loadData();
        const interval = setInterval(loadData, 2000); // Poll for updates
        return () => clearInterval(interval);
    }, []);

    async function loadData() {
        try {
            const [downloadsData, statsData, conversionsData, convStatsData] = await Promise.all([
                getDownloads(),
                getDownloadStats(),
                getConversions(),
                getConversionStats()
            ]);
            setDownloads(downloadsData);
            setStats(statsData);
            setConversions(conversionsData);
            setConversionStats(convStatsData);
        } catch (error) {
            console.error('Failed to load downloads:', error);
        } finally {
            setLoading(false);
        }
    }

    async function handleDelete(id) {
        if (confirm('Delete this download?')) {
            await deleteDownload(id);
            loadData();
        }
    }

    async function handleRetry(download) {
        try {
            await retryDownload(download.id);
            loadData();
        } catch (error) {
            alert('Retry failed: ' + error.message);
        }
    }

    async function handleMoveToChapter() {
        if (!selectedDownload || !selectedChapter) return;

        try {
            const { moveDownloadToChapter } = await import('../services/download');
            await moveDownloadToChapter(selectedDownload.id, selectedChapter);
            setShowMoveModal(false);
            setSelectedDownload(null);
            loadData();
            alert('Video moved to chapter successfully!');
        } catch (error) {
            alert('Failed to move: ' + error.message);
        }
    }

    async function openMoveModal(download) {
        setSelectedDownload(download);
        const subjectsData = await getSubjects();
        setSubjects(subjectsData);
        setShowMoveModal(true);
    }

    async function handleSubjectChange(subjectId) {
        setSelectedSubject(subjectId);
        const chaptersData = await getChapters(subjectId);
        setChapters(chaptersData);
        setSelectedChapter(null);
    }

    function getStatusIcon(status) {
        switch (status) {
            case DownloadStatus.COMPLETED: return <CheckCircle size={18} className="status-completed" />;
            case DownloadStatus.FAILED: return <XCircle size={18} className="status-failed" />;
            case DownloadStatus.DOWNLOADING: return <Download size={18} className="status-downloading" />;
            case DownloadStatus.PAUSED: return <Pause size={18} className="status-paused" />;
            default: return <Clock size={18} className="status-pending" />;
        }
    }

    function getStatusText(status) {
        switch (status) {
            case DownloadStatus.COMPLETED: return 'Completed';
            case DownloadStatus.FAILED: return 'Failed';
            case DownloadStatus.DOWNLOADING: return 'Downloading';
            case DownloadStatus.PAUSED: return 'Paused';
            case DownloadStatus.CANCELLED: return 'Cancelled';
            default: return 'Pending';
        }
    }

    if (loading) {
        return (
            <div className="downloads-page">
                <div className="page-header">
                    <div className="page-header-content">
                        <h1 className="page-header-title">Downloads</h1>
                    </div>
                </div>
                <div className="page-content">
                    <div className="skeleton skeleton-card" style={{ height: '100px' }} />
                </div>
            </div>
        );
    }

    return (
        <div className="downloads-page">
            <div className="page-header">
                <div className="page-header-content">
                    <h1 className="page-header-title">Downloads</h1>
                    <p className="page-header-subtitle">{downloads.length} downloads</p>
                </div>
            </div>

            <div className="page-content">
                {/* Tab Switcher */}
                <div className="tabs" style={{ marginBottom: 'var(--space-4)' }}>
                    <button
                        className={`tab ${activeTab === 'downloads' ? 'active' : ''}`}
                        onClick={() => setActiveTab('downloads')}
                    >
                        <Download size={16} />
                        Downloads {stats.inProgress > 0 && <span className="badge">{stats.inProgress}</span>}
                    </button>
                    <button
                        className={`tab ${activeTab === 'conversions' ? 'active' : ''}`}
                        onClick={() => setActiveTab('conversions')}
                    >
                        <Zap size={16} />
                        Conversions {(conversionStats.pending + conversionStats.converting) > 0 && (
                            <span className="badge badge-warning">{conversionStats.pending + conversionStats.converting}</span>
                        )}
                    </button>
                </div>

                {/* Stats */}
                {activeTab === 'downloads' && (
                    <div className="download-stats">
                        <div className="stat-card">
                            <Download size={20} />
                            <div>
                                <span className="stat-value">{stats.completed}</span>
                                <span className="stat-label">Completed</span>
                            </div>
                        </div>
                        <div className="stat-card">
                            <Clock size={20} />
                            <div>
                                <span className="stat-value">{stats.inProgress}</span>
                                <span className="stat-label">In Progress</span>
                            </div>
                        </div>
                        <div className="stat-card">
                            <HardDrive size={20} />
                            <div>
                                <span className="stat-value">{formatBytes(stats.totalStorageUsed)}</span>
                                <span className="stat-label">Storage</span>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'conversions' && (
                    <div className="download-stats">
                        <div className="stat-card">
                            <Clock size={20} />
                            <div>
                                <span className="stat-value">{conversionStats.pending}</span>
                                <span className="stat-label">Pending</span>
                            </div>
                        </div>
                        <div className="stat-card">
                            <RefreshCw size={20} className={conversionStats.converting > 0 ? 'spin' : ''} />
                            <div>
                                <span className="stat-value">{conversionStats.converting}</span>
                                <span className="stat-label">Converting</span>
                            </div>
                        </div>
                        <div className="stat-card">
                            <CheckCircle size={20} />
                            <div>
                                <span className="stat-value">{conversionStats.completed}</span>
                                <span className="stat-label">Completed</span>
                            </div>
                        </div>
                    </div>
                )}

                {/* Downloads List */}
                {activeTab === 'downloads' && (
                    downloads.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-state-icon">📥</div>
                            <h3 className="empty-state-title">No downloads yet</h3>
                            <p className="empty-state-text">
                                Download videos from stream links to watch offline.
                            </p>
                        </div>
                    ) : (
                        <div className="downloads-list">
                            {downloads.map(download => (
                                <div key={download.id} className="download-item card">
                                    <div className="download-info">
                                        {getStatusIcon(download.status)}
                                        <div className="download-details">
                                            <h3 className="download-title truncate">{download.title}</h3>
                                            <p className="download-meta">
                                                {getStatusText(download.status)}
                                                {download.status === DownloadStatus.DOWNLOADING && (
                                                    <> • {download.progress}% • {formatSpeed(download.speed)}</>
                                                )}
                                                {download.status === DownloadStatus.COMPLETED && (
                                                    <> • {formatBytes(download.fileSize)}</>
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {download.status === DownloadStatus.DOWNLOADING && (
                                        <div className="download-progress">
                                            <div className="progress-bar">
                                                <div
                                                    className="progress-bar-fill"
                                                    style={{ width: `${download.progress}%` }}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <div className="download-actions">
                                        {download.status === DownloadStatus.COMPLETED && (
                                            <>
                                                <button
                                                    className="btn btn-sm btn-secondary"
                                                    onClick={() => openMoveModal(download)}
                                                >
                                                    <FolderOpen size={14} />
                                                    Move to Chapter
                                                </button>
                                                <button
                                                    className="btn btn-sm btn-primary"
                                                    onClick={() => navigate(`/stream?url=${encodeURIComponent(download.localPath)}&title=${encodeURIComponent(download.title)}`)}
                                                >
                                                    <Play size={14} />
                                                    Play
                                                </button>
                                            </>
                                        )}

                                        {download.status === DownloadStatus.FAILED && (
                                            <button
                                                className="btn btn-sm btn-secondary"
                                                onClick={() => handleRetry(download)}
                                            >
                                                <RotateCcw size={14} />
                                                Retry
                                            </button>
                                        )}

                                        <button
                                            className="btn btn-sm btn-ghost"
                                            onClick={() => handleDelete(download.id)}
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                )}

                {/* Conversions List */}
                {activeTab === 'conversions' && (
                    conversions.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-state-icon">⚡</div>
                            <h3 className="empty-state-title">No conversions</h3>
                            <p className="empty-state-text">
                                M2TS to MP4 conversions will appear here.
                            </p>
                        </div>
                    ) : (
                        <div className="downloads-list">
                            {conversions.map(conversion => (
                                <div key={conversion.id} className="download-item card">
                                    <div className="download-info">
                                        {conversion.status === ConversionStatus.COMPLETED ? (
                                            <CheckCircle size={18} className="status-completed" />
                                        ) : conversion.status === ConversionStatus.CONVERTING ? (
                                            <RefreshCw size={18} className="status-downloading spin" />
                                        ) : conversion.status === ConversionStatus.FAILED ? (
                                            <XCircle size={18} className="status-failed" />
                                        ) : (
                                            <Clock size={18} className="status-pending" />
                                        )}
                                        <div className="download-details">
                                            <h3 className="download-title truncate">{conversion.originalFileName}</h3>
                                            <p className="download-meta">
                                                {conversion.status === ConversionStatus.CONVERTING ?
                                                    `Converting... ${conversion.progress}%` :
                                                    conversion.status === ConversionStatus.COMPLETED ?
                                                        'Completed' :
                                                        conversion.status === ConversionStatus.FAILED ?
                                                            `Failed: ${conversion.error}` :
                                                            'Pending'
                                                }
                                            </p>
                                        </div>
                                    </div>

                                    {conversion.status === ConversionStatus.CONVERTING && (
                                        <div className="download-progress">
                                            <div className="progress-bar">
                                                <div
                                                    className="progress-bar-fill"
                                                    style={{ width: `${conversion.progress}%` }}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <div className="download-actions">
                                        {conversion.status === ConversionStatus.COMPLETED && (
                                            <button
                                                className="btn btn-sm btn-primary"
                                                onClick={() => navigate(`/video/${conversion.resourceId}`)}
                                            >
                                                <Play size={14} />
                                                Play
                                            </button>
                                        )}
                                        {conversion.status === ConversionStatus.FAILED && (
                                            <button
                                                className="btn btn-sm btn-secondary"
                                                onClick={async () => { await retryConversion(conversion.id); loadData(); }}
                                            >
                                                <RotateCcw size={14} />
                                                Retry
                                            </button>
                                        )}
                                        {conversion.status === ConversionStatus.PENDING && (
                                            <button
                                                className="btn btn-sm btn-ghost"
                                                onClick={async () => { await cancelConversion(conversion.id); loadData(); }}
                                            >
                                                <XCircle size={14} />
                                                Cancel
                                            </button>
                                        )}
                                        {(conversion.status === ConversionStatus.COMPLETED || conversion.status === ConversionStatus.FAILED || conversion.status === ConversionStatus.CANCELLED) && (
                                            <button
                                                className="btn btn-sm btn-ghost"
                                                onClick={async () => { await deleteConversion(conversion.id); loadData(); }}
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                )}
            </div>

            {/* Move to Chapter Modal */}
            {
                showMoveModal && (
                    <div className="modal-overlay" onClick={() => setShowMoveModal(false)}>
                        <div className="modal" onClick={e => e.stopPropagation()}>
                            <div className="modal-header">
                                <h2 className="modal-title">Move to Chapter</h2>
                                <button className="btn btn-icon btn-ghost" onClick={() => setShowMoveModal(false)}>×</button>
                            </div>
                            <div className="modal-body">
                                <div className="form-group">
                                    <label className="form-label">Subject</label>
                                    <select
                                        className="form-input form-select"
                                        value={selectedSubject || ''}
                                        onChange={e => handleSubjectChange(parseInt(e.target.value))}
                                    >
                                        <option value="">Select subject</option>
                                        {subjects.map(s => (
                                            <option key={s.id} value={s.id}>{s.name}</option>
                                        ))}
                                    </select>
                                </div>

                                {selectedSubject && (
                                    <div className="form-group">
                                        <label className="form-label">Chapter</label>
                                        <select
                                            className="form-input form-select"
                                            value={selectedChapter || ''}
                                            onChange={e => setSelectedChapter(parseInt(e.target.value))}
                                        >
                                            <option value="">Select chapter</option>
                                            {chapters.map(c => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </div>
                            <div className="modal-footer">
                                <button className="btn btn-secondary" onClick={() => setShowMoveModal(false)}>
                                    Cancel
                                </button>
                                <button
                                    className="btn btn-primary"
                                    onClick={handleMoveToChapter}
                                    disabled={!selectedChapter}
                                >
                                    Move Video
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }
        </div >
    );
}

export default Downloads;
