import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
    ArrowLeft, ZoomIn, ZoomOut, Moon, Sun, Star, Bookmark, List, X
} from 'lucide-react'
import * as pdfjsLib from 'pdfjs-dist'
import { getResource, getResourceBlob, updateResource, logStudySession, calculateChapterCompletion } from '../services/db'
import './PDFViewer.css'

// Set worker path
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`

function PDFViewer() {
    const { resourceId } = useParams();
    const navigate = useNavigate();
    const containerRef = useRef(null);
    const pagesContainerRef = useRef(null);

    const [resource, setResource] = useState(null);
    const [pdfDoc, setPdfDoc] = useState(null);
    const [loading, setLoading] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(0);
    const [scale, setScale] = useState(1);
    const [darkMode, setDarkMode] = useState(false);
    const [starredPages, setStarredPages] = useState([]);
    const [readPages, setReadPages] = useState([]);
    const [showThumbnails, setShowThumbnails] = useState(false);
    const [showToolbar, setShowToolbar] = useState(true);
    const [renderedPages, setRenderedPages] = useState({});

    // Touch gesture state
    const [initialPinchDistance, setInitialPinchDistance] = useState(null);
    const [initialScale, setInitialScale] = useState(1);

    const sessionStartRef = useRef(null);
    const pageRefs = useRef([]);
    const toolbarTimeoutRef = useRef(null);

    useEffect(() => {
        loadPDF();
        return () => saveProgress();
    }, [resourceId]);

    // Render pages when PDF is loaded
    useEffect(() => {
        if (pdfDoc) {
            renderAllPages();
        }
    }, [pdfDoc, scale]);

    // Track current page from scroll position
    useEffect(() => {
        const container = pagesContainerRef.current;
        if (!container) return;

        const handleScroll = () => {
            const pages = pageRefs.current;
            const containerTop = container.scrollTop;
            const containerHeight = container.clientHeight;

            for (let i = 0; i < pages.length; i++) {
                const page = pages[i];
                if (!page) continue;
                const pageTop = page.offsetTop - container.offsetTop;
                const pageBottom = pageTop + page.clientHeight;

                if (pageTop <= containerTop + containerHeight / 2 && pageBottom >= containerTop + containerHeight / 2) {
                    if (currentPage !== i + 1) {
                        setCurrentPage(i + 1);
                        trackReadPage(i + 1);
                    }
                    break;
                }
            }
        };

        container.addEventListener('scroll', handleScroll);
        return () => container.removeEventListener('scroll', handleScroll);
    }, [pdfDoc, currentPage]);

    async function loadPDF() {
        try {
            const res = await getResource(parseInt(resourceId));
            setResource(res);
            setCurrentPage(res?.metadata?.lastPage || 1);
            setStarredPages(res?.metadata?.starredPages || []);
            setReadPages(res?.metadata?.readPages || []);

            const blob = await getResourceBlob(parseInt(resourceId));
            if (blob) {
                const arrayBuffer = await blob.arrayBuffer();
                const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
                setPdfDoc(pdf);
                setTotalPages(pdf.numPages);
                pageRefs.current = new Array(pdf.numPages).fill(null);

                await updateResource(res.id, {
                    metadata: { ...res.metadata, totalPages: pdf.numPages }
                });
            }

            sessionStartRef.current = Date.now();
        } catch (error) {
            console.error('Failed to load PDF:', error);
        } finally {
            setLoading(false);
        }
    }

    async function renderAllPages() {
        if (!pdfDoc) return;

        const pages = [];
        for (let i = 1; i <= pdfDoc.numPages; i++) {
            pages.push(renderPage(i));
        }
        await Promise.all(pages);
    }

    async function renderPage(pageNum) {
        if (!pdfDoc || renderedPages[pageNum]) return;

        try {
            const page = await pdfDoc.getPage(pageNum);
            const viewport = page.getViewport({ scale: scale * 1.5 });

            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            canvas.className = 'pdf-page-canvas';

            await page.render({ canvasContext: context, viewport }).promise;

            // Store rendered canvas
            setRenderedPages(prev => ({ ...prev, [pageNum]: canvas }));
        } catch (error) {
            console.error(`Failed to render page ${pageNum}:`, error);
        }
    }

    async function trackReadPage(pageNum) {
        if (!resource) return;

        if (!readPages.includes(pageNum)) {
            const updatedReadPages = [...readPages, pageNum];
            setReadPages(updatedReadPages); // Update local state for immediate UI feedback
            await updateResource(resource.id, {
                metadata: {
                    ...resource.metadata,
                    readPages: updatedReadPages,
                    lastPage: pageNum
                }
            });
        }
    }

    async function saveProgress() {
        if (!resource) return;

        await updateResource(resource.id, {
            lastOpened: new Date(),
            metadata: {
                ...resource.metadata,
                lastPage: currentPage,
                starredPages
            }
        });

        if (sessionStartRef.current) {
            const durationMinutes = Math.round((Date.now() - sessionStartRef.current) / 60000);
            if (durationMinutes > 0) {
                await logStudySession({
                    resourceId: resource.id,
                    duration: durationMinutes,
                    type: 'pdf'
                });
            }
        }

        // Update chapter progress
        if (resource.chapterId) {
            await calculateChapterCompletion(resource.chapterId);
        }
    }

    // Navigation
    const goToPage = (page) => {
        if (page >= 1 && page <= totalPages && pageRefs.current[page - 1]) {
            pageRefs.current[page - 1].scrollIntoView({ behavior: 'smooth', block: 'start' });
            setCurrentPage(page);
        }
    };

    // Zoom controls
    const zoomIn = () => setScale(Math.min(scale + 0.25, 3));
    const zoomOut = () => setScale(Math.max(scale - 0.25, 0.5));

    // Pinch to zoom
    const handleTouchStart = useCallback((e) => {
        if (e.touches.length === 2) {
            const distance = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            setInitialPinchDistance(distance);
            setInitialScale(scale);
        }
    }, [scale]);

    const handleTouchMove = useCallback((e) => {
        if (e.touches.length === 2 && initialPinchDistance) {
            const distance = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            const scaleChange = distance / initialPinchDistance;
            const newScale = Math.min(Math.max(initialScale * scaleChange, 0.5), 3);
            setScale(newScale);
        }
    }, [initialPinchDistance, initialScale]);

    const handleTouchEnd = useCallback(() => {
        setInitialPinchDistance(null);
    }, []);

    // Double tap to zoom
    const lastTapRef = useRef(0);
    const handleDoubleTap = useCallback((e) => {
        const now = Date.now();
        if (now - lastTapRef.current < 300) {
            // Double tap detected
            if (scale > 1) {
                setScale(1);
            } else {
                setScale(2);
            }
        }
        lastTapRef.current = now;
    }, [scale]);

    // Star page
    const toggleStarPage = () => {
        if (starredPages.includes(currentPage)) {
            setStarredPages(starredPages.filter(p => p !== currentPage));
        } else {
            setStarredPages([...starredPages, currentPage]);
        }
    };

    // Auto-hide toolbar
    const handleContainerInteraction = useCallback(() => {
        setShowToolbar(true);
        clearTimeout(toolbarTimeoutRef.current);
        toolbarTimeoutRef.current = setTimeout(() => {
            setShowToolbar(false);
        }, 3000);
    }, []);

    // Calculate reading progress from local state
    const readProgress = totalPages > 0
        ? Math.round((readPages.length / totalPages) * 100)
        : 0;

    if (loading) {
        return (
            <div className="pdf-page">
                <div className="page-header">
                    <Link to="#" onClick={() => navigate(-1)} className="page-header-back">
                        <ArrowLeft size={20} />
                    </Link>
                    <div className="page-header-content">
                        <div className="skeleton skeleton-title" />
                    </div>
                </div>
                <div className="pdf-loading">
                    <div className="loading-spinner" />
                    <p>Loading PDF...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="pdf-page">
            {/* Reading Progress Bar */}
            <div className="reading-progress-bar">
                <div className="reading-progress-fill" style={{ width: `${readProgress}%` }} />
            </div>

            {/* Floating Header */}
            <div className={`pdf-header ${showToolbar ? 'visible' : 'hidden'}`}>
                <Link to="#" onClick={() => { saveProgress(); navigate(-1); }} className="header-btn">
                    <ArrowLeft size={20} />
                </Link>
                <div className="header-title">
                    <h1 className="truncate">{resource?.title || 'PDF'}</h1>
                    <span className="page-indicator">{currentPage} / {totalPages}</span>
                </div>
                <div className="header-actions">
                    <button className="header-btn" onClick={() => setShowThumbnails(!showThumbnails)}>
                        <List size={20} />
                    </button>
                </div>
            </div>

            {/* Floating Toolbar */}
            <div className={`pdf-toolbar-float ${showToolbar ? 'visible' : 'hidden'}`}>
                <button className="toolbar-btn" onClick={zoomOut} disabled={scale <= 0.5}>
                    <ZoomOut size={18} />
                </button>
                <span className="zoom-text">{Math.round(scale * 100)}%</span>
                <button className="toolbar-btn" onClick={zoomIn} disabled={scale >= 3}>
                    <ZoomIn size={18} />
                </button>
                <div className="toolbar-divider" />
                <button
                    className={`toolbar-btn ${starredPages.includes(currentPage) ? 'active' : ''}`}
                    onClick={toggleStarPage}
                >
                    <Star size={18} fill={starredPages.includes(currentPage) ? 'currentColor' : 'none'} />
                </button>
                <button className="toolbar-btn" onClick={() => setDarkMode(!darkMode)}>
                    {darkMode ? <Sun size={18} /> : <Moon size={18} />}
                </button>
            </div>

            {/* PDF Pages Container - Continuous Scroll */}
            <div
                ref={pagesContainerRef}
                className={`pdf-pages-container ${darkMode ? 'dark-mode' : ''}`}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onClick={handleDoubleTap}
                onScroll={handleContainerInteraction}
            >
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
                    <div
                        key={pageNum}
                        ref={el => pageRefs.current[pageNum - 1] = el}
                        className="pdf-page-wrapper"
                    >
                        {renderedPages[pageNum] ? (
                            <canvas
                                ref={canvas => {
                                    if (canvas && renderedPages[pageNum]) {
                                        const ctx = canvas.getContext('2d');
                                        canvas.width = renderedPages[pageNum].width;
                                        canvas.height = renderedPages[pageNum].height;
                                        ctx.drawImage(renderedPages[pageNum], 0, 0);
                                    }
                                }}
                                className="pdf-page-canvas"
                            />
                        ) : (
                            <div className="pdf-page-placeholder">
                                <div className="loading-spinner small" />
                            </div>
                        )}
                        <div className="page-number-badge">{pageNum}</div>
                    </div>
                ))}
            </div>

            {/* Page Thumbnails Sidebar */}
            {showThumbnails && (
                <div className="thumbnails-sidebar">
                    <div className="thumbnails-header">
                        <h3>Pages</h3>
                        <button className="close-btn" onClick={() => setShowThumbnails(false)}>
                            <X size={18} />
                        </button>
                    </div>
                    <div className="thumbnails-list">
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
                            <button
                                key={pageNum}
                                className={`thumbnail-item ${currentPage === pageNum ? 'active' : ''} ${starredPages.includes(pageNum) ? 'starred' : ''}`}
                                onClick={() => { goToPage(pageNum); setShowThumbnails(false); }}
                            >
                                <span className="thumbnail-num">{pageNum}</span>
                                {starredPages.includes(pageNum) && <Star size={12} fill="currentColor" />}
                            </button>
                        ))}
                    </div>
                    {starredPages.length > 0 && (
                        <div className="starred-section">
                            <h4><Bookmark size={14} /> Starred Pages</h4>
                            <div className="starred-list">
                                {starredPages.sort((a, b) => a - b).map(pageNum => (
                                    <button
                                        key={pageNum}
                                        className="starred-item"
                                        onClick={() => { goToPage(pageNum); setShowThumbnails(false); }}
                                    >
                                        Page {pageNum}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export default PDFViewer;
