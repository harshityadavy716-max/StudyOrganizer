import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { X, Play, Pause, RotateCcw, Settings } from 'lucide-react'
import { getResource, getResourceBlob } from '../services/db'
import * as pdfjsLib from 'pdfjs-dist'
import './FocusMode.css'

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`

function FocusMode() {
    const { resourceId } = useParams();
    const navigate = useNavigate();

    const [resource, setResource] = useState(null);
    const [loading, setLoading] = useState(true);

    // Video refs
    const videoRef = useRef(null);
    const [videoUrl, setVideoUrl] = useState(null);
    const [playing, setPlaying] = useState(false);

    // PDF refs
    const canvasRef = useRef(null);
    const [pdfDoc, setPdfDoc] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(0);

    // Pomodoro
    const [pomodoroActive, setPomodoroActive] = useState(false);
    const [pomodoroTime, setPomodoroTime] = useState(25 * 60); // 25 minutes
    const [pomodoroMode, setPomodoroMode] = useState('work'); // work, break
    const [showSettings, setShowSettings] = useState(false);
    const pomodoroInterval = useRef(null);

    useEffect(() => {
        loadResource();
        enterFullscreen();

        return () => {
            exitFullscreen();
            if (pomodoroInterval.current) {
                clearInterval(pomodoroInterval.current);
            }
            if (videoUrl) URL.revokeObjectURL(videoUrl);
        };
    }, [resourceId]);

    useEffect(() => {
        if (pdfDoc && currentPage) {
            renderPDFPage(currentPage);
        }
    }, [pdfDoc, currentPage]);

    async function loadResource() {
        try {
            const res = await getResource(parseInt(resourceId));
            setResource(res);

            const blob = await getResourceBlob(parseInt(resourceId));

            if (res.type === 'video' && blob) {
                setVideoUrl(URL.createObjectURL(blob));
            } else if (res.type === 'pdf' && blob) {
                const arrayBuffer = await blob.arrayBuffer();
                const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
                setPdfDoc(pdf);
                setTotalPages(pdf.numPages);
                setCurrentPage(res?.metadata?.lastPage || 1);
            }
        } catch (error) {
            console.error('Failed to load resource:', error);
        } finally {
            setLoading(false);
        }
    }

    async function renderPDFPage(pageNum) {
        if (!pdfDoc || !canvasRef.current) return;

        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.5 });

        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;

        await page.render({ canvasContext: context, viewport }).promise;
    }

    async function enterFullscreen() {
        try {
            await document.documentElement.requestFullscreen();
        } catch { }
    }

    async function exitFullscreen() {
        try {
            if (document.fullscreenElement) {
                await document.exitFullscreen();
            }
        } catch { }
    }

    const handleExit = () => {
        if (confirm('Exit Focus Mode?')) {
            navigate(-1);
        }
    };

    // Pomodoro functions
    const startPomodoro = () => {
        setPomodoroActive(true);
        pomodoroInterval.current = setInterval(() => {
            setPomodoroTime(prev => {
                if (prev <= 1) {
                    clearInterval(pomodoroInterval.current);
                    setPomodoroActive(false);
                    // Switch modes
                    if (pomodoroMode === 'work') {
                        setPomodoroMode('break');
                        return 5 * 60; // 5 min break
                    } else {
                        setPomodoroMode('work');
                        return 25 * 60; // 25 min work
                    }
                }
                return prev - 1;
            });
        }, 1000);
    };

    const pausePomodoro = () => {
        setPomodoroActive(false);
        if (pomodoroInterval.current) {
            clearInterval(pomodoroInterval.current);
        }
    };

    const resetPomodoro = () => {
        pausePomodoro();
        setPomodoroMode('work');
        setPomodoroTime(25 * 60);
    };

    const formatPomodoroTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    if (loading) {
        return (
            <div className="focus-mode">
                <div className="focus-loading">
                    <div className="loading-spinner" />
                    <p>Entering Focus Mode...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="focus-mode">
            {/* Exit Button */}
            <button className="focus-exit" onClick={handleExit}>
                <X size={24} />
            </button>

            {/* Content */}
            <div className="focus-content">
                {resource?.type === 'video' && videoUrl && (
                    <video
                        ref={videoRef}
                        src={videoUrl}
                        className="focus-video"
                        controls
                        autoPlay
                        onPlay={() => setPlaying(true)}
                        onPause={() => setPlaying(false)}
                    />
                )}

                {resource?.type === 'pdf' && (
                    <div className="focus-pdf">
                        <canvas ref={canvasRef} className="focus-pdf-canvas" />
                        <div className="focus-pdf-controls">
                            <button
                                onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                                disabled={currentPage <= 1}
                            >
                                Previous
                            </button>
                            <span>{currentPage} / {totalPages}</span>
                            <button
                                onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                                disabled={currentPage >= totalPages}
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Pomodoro Timer */}
            <div className="focus-pomodoro">
                <div className={`pomodoro-display ${pomodoroMode}`}>
                    <span className="pomodoro-mode">{pomodoroMode === 'work' ? '🎯 Focus' : '☕ Break'}</span>
                    <span className="pomodoro-time">{formatPomodoroTime(pomodoroTime)}</span>
                </div>
                <div className="pomodoro-controls">
                    {pomodoroActive ? (
                        <button className="pomodoro-btn" onClick={pausePomodoro}>
                            <Pause size={18} />
                        </button>
                    ) : (
                        <button className="pomodoro-btn" onClick={startPomodoro}>
                            <Play size={18} />
                        </button>
                    )}
                    <button className="pomodoro-btn" onClick={resetPomodoro}>
                        <RotateCcw size={18} />
                    </button>
                </div>
            </div>
        </div>
    );
}

export default FocusMode;
