import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
    ArrowLeft, Play, Pause, SkipBack, SkipForward, Volume2, VolumeX,
    Maximize, Minimize, Settings, PictureInPicture, Lock, Unlock,
    FileText, ChevronLeft, ChevronRight, Paperclip, X, ZoomIn, ZoomOut
} from 'lucide-react'
import * as pdfjsLib from 'pdfjs-dist'
import { getResource, getResourceBlob, updateResource, logStudySession, calculateChapterCompletion, getResources, getSetting } from '../services/db'
import { createMpegtsPlayer, destroyMpegtsPlayer, loadAndPlay, isMpegtsSupported } from '../services/mpegts'
import './VideoPlayer.css'

// Set PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`

function VideoPlayer() {
    const { resourceId } = useParams();
    const navigate = useNavigate();
    const videoRef = useRef(null);
    const containerRef = useRef(null);
    const progressRef = useRef(null);
    const pdfCanvasRef = useRef(null);

    const [resource, setResource] = useState(null);
    const [videoUrl, setVideoUrl] = useState(null);
    const [loading, setLoading] = useState(true);
    const [playing, setPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [volume, setVolume] = useState(1);
    const [muted, setMuted] = useState(false);
    const [playbackRate, setPlaybackRate] = useState(1);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [showControls, setShowControls] = useState(true);
    const [showSettings, setShowSettings] = useState(false);
    const [buffered, setBuffered] = useState(0);
    const [locked, setLocked] = useState(false);
    const [seeking, setSeeking] = useState(false);
    const [seekPreview, setSeekPreview] = useState(null);
    const [doubleTapSide, setDoubleTapSide] = useState(null);
    const [longPressActive, setLongPressActive] = useState(false);

    // Attachment panel state
    const [showAttachment, setShowAttachment] = useState(false);
    const [attachments, setAttachments] = useState([]);
    const [selectedAttachment, setSelectedAttachment] = useState(null);
    const [pdfDoc, setPdfDoc] = useState(null);
    const [pdfPage, setPdfPage] = useState(1);
    const [pdfTotalPages, setPdfTotalPages] = useState(0);
    const [pdfScale, setPdfScale] = useState(1);

    const controlsTimeoutRef = useRef(null);
    const sessionStartRef = useRef(null);
    const lastTapRef = useRef({ time: 0, x: 0 });
    const longPressTimeoutRef = useRef(null);
    const originalPlaybackRate = useRef(1);
    const mpegtsPlayerRef = useRef(null); // For M2TS playback

    // Configurable controls timeout
    const [controlsTimeout, setControlsTimeout] = useState(3000);

    useEffect(() => {
        loadVideo();
        loadControlsTimeout();
        return () => {
            // Cleanup mpegts player if used
            if (mpegtsPlayerRef.current) {
                destroyMpegtsPlayer(mpegtsPlayerRef.current);
                mpegtsPlayerRef.current = null;
            }
            if (videoUrl) URL.revokeObjectURL(videoUrl);
            saveProgress();
        };
    }, [resourceId]);

    async function loadControlsTimeout() {
        const timeout = await getSetting('videoControlsTimeout');
        if (timeout) {
            setControlsTimeout(parseInt(timeout) * 1000);
        }
    }

    // Fullscreen change listener
    useEffect(() => {
        const handleFullscreenChange = () => {
            setIsFullscreen(!!document.fullscreenElement);
        };
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }, []);

    // Load and render PDF when attachment changes
    useEffect(() => {
        if (selectedAttachment && selectedAttachment.type === 'pdf') {
            loadAttachmentPDF(selectedAttachment);
        }
    }, [selectedAttachment]);

    // Render PDF page when page or scale changes
    useEffect(() => {
        if (pdfDoc) {
            renderPdfPage();
        }
    }, [pdfDoc, pdfPage, pdfScale]);

    async function loadVideo() {
        try {
            console.log('Loading video resource:', resourceId);
            const res = await getResource(parseInt(resourceId));
            console.log('Resource loaded:', res);
            setResource(res);

            const blob = await getResourceBlob(parseInt(resourceId));
            console.log('Blob loaded:', blob);

            if (blob) {
                const url = URL.createObjectURL(blob);
                setVideoUrl(url);
                console.log('Video URL created, format:', res?.metadata?.fileFormat);

                // Check if this is an M2TS file that needs mpegts.js
                const fileFormat = res?.metadata?.fileFormat;
                if (fileFormat === 'm2ts') {
                    console.log('M2TS format detected, will use mpegts.js');
                    // mpegts.js will be initialized after video element mounts
                    // We'll handle this in a separate useEffect
                }
            } else if (res?.metadata?.fileFormat === 'converting') {
                // Video is still being converted
                console.log('Video is still being converted, showing placeholder');
            } else {
                console.error('No blob found for video resource');
            }

            // Load attachments (other resources in same chapter)
            if (res?.chapterId) {
                const chapterResources = await getResources(res.chapterId);
                const pdfAttachments = chapterResources.filter(r => r.type === 'pdf' || r.type === 'note');
                setAttachments(pdfAttachments);
            }

            sessionStartRef.current = Date.now();
        } catch (error) {
            console.error('Failed to load video:', error);
        } finally {
            setLoading(false);
        }
    }

    // Initialize mpegts.js player for M2TS files
    useEffect(() => {
        if (!videoUrl || resource?.metadata?.fileFormat !== 'm2ts') {
            return;
        }

        if (!isMpegtsSupported()) {
            console.error('mpegts.js is not supported in this browser');
            return;
        }

        // Use timeout to ensure video element is mounted and ref is ready
        const initTimeout = setTimeout(() => {
            const videoElement = videoRef.current;
            if (!videoElement) {
                console.error('Video element not found for mpegts.js');
                return;
            }

            try {
                console.log('Initializing mpegts.js player for M2TS with URL:', videoUrl);

                // Destroy existing player if any
                if (mpegtsPlayerRef.current) {
                    destroyMpegtsPlayer(mpegtsPlayerRef.current);
                    mpegtsPlayerRef.current = null;
                }

                const player = createMpegtsPlayer(videoElement, videoUrl);
                mpegtsPlayerRef.current = player;

                // Load the stream
                loadAndPlay(player);
                console.log('mpegts.js player loaded successfully');
            } catch (error) {
                console.error('Failed to initialize mpegts.js:', error);
            }
        }, 100); // Small delay to ensure DOM is ready

        return () => {
            clearTimeout(initTimeout);
            if (mpegtsPlayerRef.current) {
                destroyMpegtsPlayer(mpegtsPlayerRef.current);
                mpegtsPlayerRef.current = null;
            }
        };
    }, [videoUrl, resource?.metadata?.fileFormat]);

    async function loadAttachmentPDF(attachment) {
        try {
            const blob = await getResourceBlob(attachment.id);
            if (blob) {
                const arrayBuffer = await blob.arrayBuffer();
                const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
                setPdfDoc(pdf);
                setPdfTotalPages(pdf.numPages);
                setPdfPage(1);
            }
        } catch (error) {
            console.error('Failed to load PDF:', error);
        }
    }

    async function renderPdfPage() {
        if (!pdfDoc || !pdfCanvasRef.current) return;

        try {
            const page = await pdfDoc.getPage(pdfPage);
            const viewport = page.getViewport({ scale: pdfScale });

            const canvas = pdfCanvasRef.current;
            const context = canvas.getContext('2d');
            canvas.height = viewport.height;
            canvas.width = viewport.width;

            await page.render({ canvasContext: context, viewport }).promise;
        } catch (error) {
            console.error('Failed to render PDF page:', error);
        }
    }

    async function saveProgress() {
        if (!resource || !videoRef.current) return;

        const video = videoRef.current;
        const watchedPercent = duration > 0 ? Math.round((video.currentTime / duration) * 100) : 0;

        await updateResource(resource.id, {
            lastOpened: new Date(),
            metadata: {
                ...resource.metadata,
                lastPosition: video.currentTime,
                watchedPercent: Math.max(resource.metadata?.watchedPercent || 0, watchedPercent)
            }
        });

        if (sessionStartRef.current) {
            const durationMinutes = Math.round((Date.now() - sessionStartRef.current) / 60000);
            if (durationMinutes > 0) {
                await logStudySession({
                    resourceId: resource.id,
                    duration: durationMinutes,
                    type: 'video'
                });
            }
        }

        // Update chapter progress
        if (resource.chapterId) {
            await calculateChapterCompletion(resource.chapterId);
        }
    }

    // Video event handlers
    const handleLoadedMetadata = () => {
        const video = videoRef.current;
        setDuration(video.duration);
        if (resource?.metadata?.lastPosition) {
            video.currentTime = resource.metadata.lastPosition;
        }
        // Auto-play when video loads
        video.play().catch(err => console.log('Autoplay blocked:', err));
    };

    const handleTimeUpdate = () => {
        if (!seeking) {
            setCurrentTime(videoRef.current.currentTime);
        }
    };

    const handleProgress = () => {
        const video = videoRef.current;
        if (video.buffered.length > 0) {
            const bufferedEnd = video.buffered.end(video.buffered.length - 1);
            setBuffered((bufferedEnd / video.duration) * 100);
        }
    };

    const handlePlay = () => setPlaying(true);
    const handlePause = () => setPlaying(false);
    const handleEnded = () => {
        setPlaying(false);
        saveProgress();
    };

    // Control functions
    const togglePlay = () => {
        const video = videoRef.current;
        if (playing) {
            video.pause();
        } else {
            video.play();
        }
    };

    const skip = (seconds) => {
        const video = videoRef.current;
        video.currentTime = Math.max(0, Math.min(video.currentTime + seconds, duration));
    };

    const handleSeekStart = (e) => {
        setSeeking(true);
        handleSeekMove(e);
    };

    const handleSeekMove = (e) => {
        if (!progressRef.current) return;
        const rect = progressRef.current.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const pos = Math.max(0, Math.min((clientX - rect.left) / rect.width, 1));
        setSeekPreview(pos * duration);
        if (seeking) {
            setCurrentTime(pos * duration);
        }
    };

    const handleSeekEnd = (e) => {
        if (seeking && seekPreview !== null) {
            videoRef.current.currentTime = seekPreview;
        }
        setSeeking(false);
        setSeekPreview(null);
    };

    const toggleMute = () => {
        videoRef.current.muted = !muted;
        setMuted(!muted);
    };

    const handleVolumeChange = (e) => {
        const value = parseFloat(e.target.value);
        videoRef.current.volume = value;
        setVolume(value);
        setMuted(value === 0);
    };

    const changePlaybackRate = (rate) => {
        videoRef.current.playbackRate = rate;
        setPlaybackRate(rate);
        setShowSettings(false);
    };

    const toggleFullscreen = async () => {
        if (!document.fullscreenElement) {
            await containerRef.current.requestFullscreen();
            try {
                await screen.orientation?.lock('landscape');
            } catch { }
        } else {
            await document.exitFullscreen();
            try {
                await screen.orientation?.unlock();
            } catch { }
        }
    };

    const togglePiP = async () => {
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else {
                await videoRef.current.requestPictureInPicture();
            }
        } catch (error) {
            console.error('PiP failed:', error);
        }
    };

    // Touch gestures
    const handleVideoClick = useCallback((e) => {
        if (locked) return;

        // Ignore clicks on interactive elements - they handle their own clicks
        if (e.target.closest('.video-controls') ||
            e.target.closest('.video-topbar') ||
            e.target.closest('.speed-menu') ||
            e.target.closest('.play-overlay') ||
            e.target.closest('.lock-overlay') ||
            e.target.closest('button')) {
            // Reset auto-hide timeout when clicking controls
            clearTimeout(controlsTimeoutRef.current);
            if (playing && showControls) {
                controlsTimeoutRef.current = setTimeout(() => {
                    setShowControls(false);
                }, controlsTimeout);
            }
            return;
        }

        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX || (e.touches && e.touches[0].clientX);
        const relativeX = x - rect.left;
        const width = rect.width;
        const now = Date.now();

        // Double tap detection
        if (now - lastTapRef.current.time < 300 && Math.abs(x - lastTapRef.current.x) < 50) {
            // Double tap
            if (relativeX < width / 3) {
                skip(-10);
                setDoubleTapSide('left');
                setTimeout(() => setDoubleTapSide(null), 500);
            } else if (relativeX > (width * 2) / 3) {
                skip(10);
                setDoubleTapSide('right');
                setTimeout(() => setDoubleTapSide(null), 500);
            } else {
                togglePlay();
            }
            lastTapRef.current = { time: 0, x: 0 };
        } else {
            // Single tap - TOGGLE controls visibility
            lastTapRef.current = { time: now, x };

            clearTimeout(controlsTimeoutRef.current);

            if (showControls) {
                // Hide controls immediately on single tap
                setShowControls(false);
            } else {
                // Show controls and set auto-hide timeout
                setShowControls(true);
                if (playing) {
                    controlsTimeoutRef.current = setTimeout(() => {
                        setShowControls(false);
                    }, controlsTimeout);
                }
            }
        }
    }, [locked, playing, controlsTimeout, showControls]);

    // Long press for 2x speed
    const handleTouchStart = useCallback((e) => {
        if (locked) return;
        longPressTimeoutRef.current = setTimeout(() => {
            originalPlaybackRate.current = playbackRate;
            videoRef.current.playbackRate = 2;
            setPlaybackRate(2);
            setLongPressActive(true);
        }, 500);
    }, [locked, playbackRate]);

    const handleTouchEnd = useCallback(() => {
        clearTimeout(longPressTimeoutRef.current);
        if (longPressActive) {
            videoRef.current.playbackRate = originalPlaybackRate.current;
            setPlaybackRate(originalPlaybackRate.current);
            setLongPressActive(false);
        }
    }, [longPressActive]);

    // Show/hide controls with timeout
    const handleMouseMove = useCallback(() => {
        if (locked) return;
        setShowControls(true);
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = setTimeout(() => {
            if (playing) setShowControls(false);
        }, controlsTimeout);
    }, [playing, locked, controlsTimeout]);

    const formatTime = (seconds) => {
        if (isNaN(seconds)) return '0:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

    if (loading) {
        return (
            <div className="video-page">
                <div className="video-loading">
                    <div className="loading-spinner" />
                    <p>Loading video...</p>
                </div>
            </div>
        );
    }

    return (
        <div
            ref={containerRef}
            className={`video-page ${isFullscreen ? 'fullscreen' : ''} ${showAttachment ? 'with-attachment' : ''}`}
        >
            {/* Video Container */}
            <div
                className={`video-container ${showControls ? 'show-controls' : ''}`}
                onMouseMove={handleMouseMove}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onClick={handleVideoClick}
            >
                {/* Converting placeholder */}
                {resource?.metadata?.fileFormat === 'converting' && (
                    <div className="video-converting-placeholder" style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: '100%',
                        background: 'var(--bg-primary)',
                        color: 'var(--text-secondary)'
                    }}>
                        <div className="spinner" style={{ marginBottom: 'var(--space-4)' }}></div>
                        <h3 style={{ marginBottom: 'var(--space-2)' }}>Converting to MP4...</h3>
                        <p>Check Downloads → Conversions for progress</p>
                    </div>
                )}

                {/* Video Element - only render if we have URL and not converting */}
                {videoUrl && resource?.metadata?.fileFormat !== 'converting' && (
                    <video
                        ref={videoRef}
                        src={resource?.metadata?.fileFormat !== 'm2ts' ? videoUrl : undefined}
                        className="video-element"
                        onLoadedMetadata={handleLoadedMetadata}
                        onTimeUpdate={handleTimeUpdate}
                        onProgress={handleProgress}
                        onPlay={handlePlay}
                        onPause={handlePause}
                        onEnded={handleEnded}
                        playsInline
                    />
                )}

                {/* Double Tap Indicators */}
                {doubleTapSide === 'left' && (
                    <div className="double-tap-indicator left">
                        <SkipBack size={32} />
                        <span>-10s</span>
                    </div>
                )}
                {doubleTapSide === 'right' && (
                    <div className="double-tap-indicator right">
                        <SkipForward size={32} />
                        <span>+10s</span>
                    </div>
                )}

                {/* Long Press Indicator */}
                {longPressActive && (
                    <div className="speed-indicator">2x Speed</div>
                )}

                {/* Play/Pause Overlay */}
                {!playing && showControls && !locked && (
                    <button className="play-overlay" onClick={togglePlay}>
                        <Play size={64} fill="currentColor" />
                    </button>
                )}

                {/* Lock Overlay */}
                {locked && (
                    <div className="lock-overlay" onClick={() => setLocked(false)}>
                        <Lock size={24} />
                        <span>Tap to unlock</span>
                    </div>
                )}

                {/* Top Bar */}
                <div className={`video-topbar ${showControls && !locked ? 'visible' : ''}`}>
                    <Link to="#" onClick={() => { saveProgress(); navigate(-1); }} className="topbar-btn">
                        <ArrowLeft size={22} />
                    </Link>
                    <h1 className="video-title truncate">{resource?.title || 'Video'}</h1>
                    <div className="topbar-actions">
                        {attachments.length > 0 && (
                            <button
                                className={`topbar-btn ${showAttachment ? 'active' : ''}`}
                                onClick={() => setShowAttachment(!showAttachment)}
                            >
                                <Paperclip size={20} />
                            </button>
                        )}
                        <button className="topbar-btn" onClick={togglePiP}>
                            <PictureInPicture size={20} />
                        </button>
                    </div>
                </div>

                {/* Bottom Controls */}
                <div className={`video-controls ${showControls && !locked ? 'visible' : ''}`}>
                    {/* Progress bar */}
                    <div
                        ref={progressRef}
                        className="progress-bar"
                        onMouseDown={handleSeekStart}
                        onMouseMove={seeking ? handleSeekMove : undefined}
                        onMouseUp={handleSeekEnd}
                        onMouseLeave={handleSeekEnd}
                        onTouchStart={handleSeekStart}
                        onTouchMove={handleSeekMove}
                        onTouchEnd={handleSeekEnd}
                    >
                        <div className="progress-buffer" style={{ width: `${buffered}%` }} />
                        <div className="progress-filled" style={{ width: `${progressPercent}%` }} />
                        <div className="progress-thumb" style={{ left: `${progressPercent}%` }} />
                        {seekPreview !== null && (
                            <div className="seek-preview" style={{ left: `${(seekPreview / duration) * 100}%` }}>
                                {formatTime(seekPreview)}
                            </div>
                        )}
                    </div>

                    {/* Control buttons */}
                    <div className="controls-row">
                        <div className="controls-left">
                            <button className="control-btn" onClick={togglePlay}>
                                {playing ? <Pause size={28} /> : <Play size={28} fill="currentColor" />}
                            </button>
                            <button className="control-btn" onClick={() => skip(-10)}>
                                <SkipBack size={22} />
                            </button>
                            <button className="control-btn" onClick={() => skip(10)}>
                                <SkipForward size={22} />
                            </button>
                            <span className="time-display">
                                {formatTime(currentTime)} / {formatTime(duration)}
                            </span>
                        </div>

                        <div className="controls-right">
                            {/* Volume (desktop) */}
                            <div className="volume-control">
                                <button className="control-btn" onClick={toggleMute}>
                                    {muted || volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
                                </button>
                                <input
                                    type="range"
                                    min="0"
                                    max="1"
                                    step="0.1"
                                    value={muted ? 0 : volume}
                                    onChange={handleVolumeChange}
                                    className="volume-slider"
                                />
                            </div>

                            {/* Speed Control - YouTube Style */}
                            <div className="speed-control">
                                <button
                                    className="control-btn"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setShowSettings(!showSettings);
                                    }}
                                >
                                    <Settings size={20} />
                                </button>
                                {showSettings && (
                                    <div className="speed-menu" onClick={(e) => e.stopPropagation()}>
                                        <div className="speed-menu-header">Playback Speed</div>
                                        {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(rate => (
                                            <button
                                                key={rate}
                                                className={`speed-option ${playbackRate === rate ? 'active' : ''}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    changePlaybackRate(rate);
                                                }}
                                            >
                                                <span className="speed-check">{playbackRate === rate ? '✓' : ''}</span>
                                                <span>{rate === 1 ? 'Normal' : `${rate}x`}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Lock */}
                            <button className="control-btn" onClick={() => setLocked(true)}>
                                <Lock size={18} />
                            </button>

                            {/* Fullscreen */}
                            <button className="control-btn" onClick={toggleFullscreen}>
                                {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Attachment Panel */}
            {showAttachment && (
                <div className="attachment-panel">
                    <div className="attachment-header">
                        <h3>
                            <Paperclip size={16} />
                            Related Notes
                        </h3>
                        <button className="close-btn" onClick={() => setShowAttachment(false)}>
                            <X size={18} />
                        </button>
                    </div>

                    {/* Attachment Selection */}
                    <div className="attachment-tabs">
                        {attachments.map(att => (
                            <button
                                key={att.id}
                                className={`attachment-tab ${selectedAttachment?.id === att.id ? 'active' : ''}`}
                                onClick={() => setSelectedAttachment(att)}
                            >
                                <FileText size={14} />
                                <span className="truncate">{att.title}</span>
                            </button>
                        ))}
                    </div>

                    {/* PDF Viewer */}
                    {selectedAttachment && pdfDoc && (
                        <div className="attachment-content">
                            <div className="pdf-toolbar">
                                <button onClick={() => setPdfPage(Math.max(1, pdfPage - 1))} disabled={pdfPage <= 1}>
                                    <ChevronLeft size={18} />
                                </button>
                                <span>{pdfPage} / {pdfTotalPages}</span>
                                <button onClick={() => setPdfPage(Math.min(pdfTotalPages, pdfPage + 1))} disabled={pdfPage >= pdfTotalPages}>
                                    <ChevronRight size={18} />
                                </button>
                                <div className="pdf-zoom">
                                    <button onClick={() => setPdfScale(Math.max(0.5, pdfScale - 0.25))}>
                                        <ZoomOut size={16} />
                                    </button>
                                    <span>{Math.round(pdfScale * 100)}%</span>
                                    <button onClick={() => setPdfScale(Math.min(2, pdfScale + 0.25))}>
                                        <ZoomIn size={16} />
                                    </button>
                                </div>
                            </div>
                            <div className="pdf-container">
                                <canvas ref={pdfCanvasRef} className="pdf-canvas" />
                            </div>
                        </div>
                    )}

                    {!selectedAttachment && attachments.length > 0 && (
                        <div className="attachment-placeholder">
                            <FileText size={32} />
                            <p>Select a document to view</p>
                        </div>
                    )}
                </div>
            )}

            {/* Video Info (non-fullscreen) */}
            {!isFullscreen && !showAttachment && (
                <div className="video-info">
                    <h2>{resource?.title}</h2>
                    <p className="video-stats">
                        {Math.round(resource?.metadata?.watchedPercent || 0)}% watched
                        {attachments.length > 0 && (
                            <span className="attachment-badge" onClick={() => setShowAttachment(true)}>
                                <Paperclip size={14} /> {attachments.length} attachment{attachments.length > 1 ? 's' : ''}
                            </span>
                        )}
                    </p>
                </div>
            )}
        </div>
    );
}

export default VideoPlayer;
