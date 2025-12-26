import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, ZoomIn, ZoomOut, RotateCw, Download } from 'lucide-react'
import { getResource, getResourceBlob, updateResource, logStudySession } from '../services/db'
import './ImageViewer.css'

function ImageViewer() {
    const { resourceId } = useParams();
    const navigate = useNavigate();

    const [resource, setResource] = useState(null);
    const [imageUrl, setImageUrl] = useState(null);
    const [loading, setLoading] = useState(true);
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0);

    const sessionStartRef = useState(null);

    useEffect(() => {
        loadImage();
        return () => {
            if (imageUrl) URL.revokeObjectURL(imageUrl);
            saveSession();
        };
    }, [resourceId]);

    async function loadImage() {
        try {
            console.log('Loading image resource:', resourceId);
            const res = await getResource(parseInt(resourceId));
            console.log('Resource:', res);
            setResource(res);

            const blob = await getResourceBlob(parseInt(resourceId));
            console.log('Blob:', blob);
            if (blob) {
                const url = URL.createObjectURL(blob);
                setImageUrl(url);
                console.log('Image URL created:', url);
            } else {
                console.error('No blob found for resource');
            }

            sessionStartRef.current = Date.now();
        } catch (error) {
            console.error('Failed to load image:', error);
        } finally {
            setLoading(false);
        }
    }

    async function saveSession() {
        if (!resource || !sessionStartRef.current) return;

        await updateResource(resource.id, { lastOpened: new Date() });

        const durationMinutes = Math.round((Date.now() - sessionStartRef.current) / 60000);
        if (durationMinutes > 0) {
            await logStudySession({
                resourceId: resource.id,
                duration: durationMinutes,
                type: 'image'
            });
        }
    }

    const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 3));
    const handleZoomOut = () => setZoom(prev => Math.max(prev - 0.25, 0.5));
    const handleRotate = () => setRotation(prev => (prev + 90) % 360);

    const handleDownload = () => {
        if (!imageUrl) return;
        const a = document.createElement('a');
        a.href = imageUrl;
        a.download = resource?.title || 'image';
        a.click();
    };

    if (loading) {
        return (
            <div className="image-page">
                <div className="page-header">
                    <Link to="#" onClick={() => navigate(-1)} className="page-header-back">
                        <ArrowLeft size={20} />
                    </Link>
                    <div className="page-header-content">
                        <div className="skeleton skeleton-title" />
                    </div>
                </div>
                <div className="image-container skeleton" style={{ aspectRatio: '4/3' }} />
            </div>
        );
    }

    return (
        <div className="image-page">
            {/* Header */}
            <div className="page-header">
                <Link to="#" onClick={() => { saveSession(); navigate(-1); }} className="page-header-back">
                    <ArrowLeft size={20} />
                </Link>
                <div className="page-header-content">
                    <h1 className="page-header-title truncate">{resource?.title || 'Image'}</h1>
                </div>
                <div className="page-header-actions">
                    <button className="btn btn-icon btn-ghost" onClick={handleDownload} title="Download">
                        <Download size={20} />
                    </button>
                </div>
            </div>

            {/* Image Container */}
            <div className="image-container">
                {imageUrl ? (
                    <img
                        src={imageUrl}
                        alt={resource?.title}
                        className="image-element"
                        style={{
                            transform: `scale(${zoom}) rotate(${rotation}deg)`
                        }}
                    />
                ) : (
                    <div className="no-image">No image available</div>
                )}
            </div>

            {/* Controls */}
            <div className="image-controls">
                <button className="control-btn" onClick={handleZoomOut} title="Zoom Out">
                    <ZoomOut size={20} />
                </button>
                <span className="zoom-level">{Math.round(zoom * 100)}%</span>
                <button className="control-btn" onClick={handleZoomIn} title="Zoom In">
                    <ZoomIn size={20} />
                </button>
                <button className="control-btn" onClick={handleRotate} title="Rotate">
                    <RotateCw size={20} />
                </button>
            </div>
        </div>
    );
}

export default ImageViewer;
