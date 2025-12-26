import { useState, useEffect, useRef } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import {
    ArrowLeft, Play, Pause, Volume2, VolumeX, Maximize, Minimize,
    PictureInPicture, Info
} from 'lucide-react'
import { getResource } from '../services/db'
import { isM2TSFile, createMpegtsPlayer, destroyMpegtsPlayer, loadAndPlay } from '../services/mpegts'
import './StreamPlayer.css'

function StreamPlayer() {
    const { resourceId } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const videoRef = useRef(null);
    const containerRef = useRef(null);
    const mpegtsPlayerRef = useRef(null);

    const [url, setUrl] = useState('');
    const [title, setTitle] = useState('');
    const [playing, setPlaying] = useState(false);
    const [volume, setVolume] = useState(1);
    const [muted, setMuted] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [showControls, setShowControls] = useState(true);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const controlsTimeoutRef = useRef(null);

    useEffect(() => {
        loadStream();
        return () => {
            if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
            // Cleanup mpegts player on unmount
            if (mpegtsPlayerRef.current) {
                destroyMpegtsPlayer(mpegtsPlayerRef.current);
                mpegtsPlayerRef.current = null;
            }
        };
    }, [resourceId, searchParams]);

    async function loadStream() {
        try {
            setLoading(true);
            setError(null);

            // Case 1: URL passed directly (e.g. from Downloads)
            const paramUrl = searchParams.get('url');
            const paramTitle = searchParams.get('title');

            if (paramUrl) {
                setUrl(decodeURIComponent(paramUrl));
                setTitle(paramTitle ? decodeURIComponent(paramTitle) : 'Stream');
                setLoading(false);
                return;
            }

            // Case 2: Resource ID passed
            if (resourceId) {
                const resource = await getResource(parseInt(resourceId));
                if (resource && resource.metadata?.streamUrl) {
                    setUrl(resource.metadata.streamUrl);
                    setTitle(resource.title);
                } else {
                    throw new Error('Stream resource not found');
                }
            } else {
                throw new Error('No stream URL provided');
            }
        } catch (err) {
            console.error('Failed to load stream:', err);
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    // Initialize mpegts player for m2ts files
    useEffect(() => {
        if (!url || !videoRef.current) return;

        // Check if this is an m2ts file
        if (isM2TSFile(url)) {
            try {
                // Clean up any existing player
                if (mpegtsPlayerRef.current) {
                    destroyMpegtsPlayer(mpegtsPlayerRef.current);
                }

                // Create and initialize mpegts player
                const player = createMpegtsPlayer(videoRef.current, url);
                mpegtsPlayerRef.current = player;

                // Load and start playback
                loadAndPlay(player);

                console.log('mpegts.js player initialized for m2ts file');
            } catch (error) {
                console.error('Failed to initialize mpegts player:', error);
                setError('Failed to load m2ts video. ' + error.message);
            }
        } else {
            // For non-m2ts files, clean up any existing mpegts player
            if (mpegtsPlayerRef.current) {
                destroyMpegtsPlayer(mpegtsPlayerRef.current);
                mpegtsPlayerRef.current = null;
            }
        }

        // Cleanup on URL change
        return () => {
            if (mpegtsPlayerRef.current) {
                destroyMpegtsPlayer(mpegtsPlayerRef.current);
                mpegtsPlayerRef.current = null;
            }
        };
    }, [url]);

    const togglePlay = () => {
        if (videoRef.current) {
            if (playing) {
                videoRef.current.pause();
            } else {
                videoRef.current.play();
            }
            setPlaying(!playing);
        }
    };

    const toggleMute = () => {
        if (videoRef.current) {
            videoRef.current.muted = !muted;
            setMuted(!muted);
        }
    };

    const handleVolumeChange = (e) => {
        const val = parseFloat(e.target.value);
        if (videoRef.current) {
            videoRef.current.volume = val;
            setVolume(val);
            setMuted(val === 0);
        }
    };

    const toggleFullscreen = async () => {
        if (!containerRef.current) return;

        if (!document.fullscreenElement) {
            await containerRef.current.requestFullscreen();
            setIsFullscreen(true);
            try {
                await screen.orientation?.lock('landscape');
            } catch (e) {
                // Ignore key errors
            }
        } else {
            await document.exitFullscreen();
            setIsFullscreen(false);
            try {
                await screen.orientation?.unlock();
            } catch (e) {
                // Ignore
            }
        }
    };

    const togglePiP = async () => {
        if (!videoRef.current) return;
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else {
                await videoRef.current.requestPictureInPicture();
            }
        } catch (err) {
            console.error('PiP failed:', err);
        }
    };

    const handleMouseMove = () => {
        setShowControls(true);
        if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = setTimeout(() => {
            if (playing) setShowControls(false);
        }, 3000);
    };

    if (loading) {
        return (
            <div className="stream-loading">
                <div className="loading-spinner"></div>
                <p>Loading stream...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="stream-loading">
                <Info size={48} className="text-error" />
                <p>Error: {error}</p>
                <button className="btn btn-primary" onClick={() => navigate(-1)}>
                    Go Back
                </button>
            </div>
        );
    }

    return (
        <div
            className={`stream-player-page ${isFullscreen ? 'fullscreen' : ''}`}
            ref={containerRef}
            onMouseMove={handleMouseMove}
            onTouchStart={handleMouseMove}
        >
            <div className={`stream-container ${showControls ? 'show-controls' : ''}`}>
                <video
                    ref={videoRef}
                    src={isM2TSFile(url) ? undefined : url}
                    className="stream-video"
                    autoPlay
                    playsInline
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onError={(e) => setError("Video failed to play. Check URL or connection.")}
                />

                {/* Play/Pause Center Overlay */}
                {!playing && (
                    <div className="play-center" onClick={togglePlay}>
                        <Play size={40} fill="currentColor" />
                    </div>
                )}

                {/* Controls Overlay */}
                <div className="stream-controls-overlay">
                    {/* Top Bar */}
                    <div className="stream-topbar">
                        <button className="topbar-btn" onClick={() => navigate(-1)}>
                            <ArrowLeft size={24} />
                        </button>
                        <h1 className="stream-title truncate">{title}</h1>
                        <button className="topbar-btn" onClick={togglePiP}>
                            <PictureInPicture size={20} />
                        </button>
                    </div>

                    {/* Bottom Controls */}
                    <div className="stream-controls">
                        <div className="controls-row">
                            <div className="controls-left">
                                <button className="control-btn" onClick={togglePlay}>
                                    {playing ? <Pause size={24} /> : <Play size={24} fill="currentColor" />}
                                </button>

                                <div className="volume-control">
                                    <button className="control-btn" onClick={toggleMute}>
                                        {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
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
                            </div>

                            <div className="controls-right">
                                <button className="control-btn" onClick={toggleFullscreen}>
                                    {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default StreamPlayer;
