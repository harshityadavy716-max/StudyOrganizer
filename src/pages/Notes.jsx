import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Save, Eye, Edit3, Download } from 'lucide-react'
import { marked } from 'marked'
import { getResource, updateResource } from '../services/db'
import './Notes.css'

function Notes() {
    const { resourceId } = useParams();
    const navigate = useNavigate();
    const textareaRef = useRef(null);

    const [resource, setResource] = useState(null);
    const [content, setContent] = useState('');
    const [title, setTitle] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isPreview, setIsPreview] = useState(false);
    const [lastSaved, setLastSaved] = useState(null);

    const autoSaveTimerRef = useRef(null);

    useEffect(() => {
        loadNote();
        return () => {
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
            }
        };
    }, [resourceId]);

    async function loadNote() {
        try {
            const res = await getResource(parseInt(resourceId));
            setResource(res);
            setTitle(res?.title || '');
            setContent(res?.content || '');
        } catch (error) {
            console.error('Failed to load note:', error);
        } finally {
            setLoading(false);
        }
    }

    async function saveNote() {
        if (!resource) return;

        setSaving(true);
        try {
            await updateResource(resource.id, {
                title,
                content,
                lastOpened: new Date()
            });
            setLastSaved(new Date());
        } catch (error) {
            console.error('Failed to save note:', error);
        } finally {
            setSaving(false);
        }
    }

    const handleContentChange = (e) => {
        setContent(e.target.value);

        // Auto-save after 2 seconds of inactivity
        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
        }
        autoSaveTimerRef.current = setTimeout(saveNote, 2000);
    };

    const handleTitleChange = (e) => {
        setTitle(e.target.value);

        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
        }
        autoSaveTimerRef.current = setTimeout(saveNote, 2000);
    };

    const exportAsPDF = () => {
        // Create printable version
        const printWindow = window.open('', '_blank');
        const htmlContent = marked(content);

        printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title}</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            max-width: 800px;
            margin: 40px auto;
            padding: 20px;
            line-height: 1.6;
          }
          h1, h2, h3 { margin-top: 1.5em; }
          code {
            background: #f4f4f4;
            padding: 2px 6px;
            border-radius: 3px;
          }
          pre {
            background: #f4f4f4;
            padding: 15px;
            border-radius: 5px;
            overflow-x: auto;
          }
          blockquote {
            border-left: 4px solid #ddd;
            margin: 0;
            padding-left: 16px;
            color: #666;
          }
        </style>
      </head>
      <body>
        <h1>${title}</h1>
        ${htmlContent}
      </body>
      </html>
    `);

        printWindow.document.close();
        printWindow.print();
    };

    const insertTemplate = (template) => {
        const textarea = textareaRef.current;
        if (!textarea) return;

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const newContent = content.substring(0, start) + template + content.substring(end);
        setContent(newContent);

        // Move cursor to end of inserted template
        setTimeout(() => {
            textarea.selectionStart = textarea.selectionEnd = start + template.length;
            textarea.focus();
        }, 0);
    };

    if (loading) {
        return (
            <div className="notes-page">
                <div className="page-header">
                    <Link to="#" onClick={() => navigate(-1)} className="page-header-back">
                        <ArrowLeft size={20} />
                    </Link>
                    <div className="page-header-content">
                        <div className="skeleton skeleton-title" />
                    </div>
                </div>
                <div className="notes-loading">
                    <div className="loading-spinner" />
                </div>
            </div>
        );
    }

    return (
        <div className="notes-page">
            {/* Header */}
            <div className="page-header">
                <Link to="#" onClick={() => { saveNote(); navigate(-1); }} className="page-header-back">
                    <ArrowLeft size={20} />
                </Link>
                <div className="page-header-content">
                    <input
                        type="text"
                        className="note-title-input"
                        value={title}
                        onChange={handleTitleChange}
                        placeholder="Note title..."
                    />
                </div>
                <div className="page-header-actions">
                    <button
                        className="btn btn-icon btn-ghost"
                        onClick={() => setIsPreview(!isPreview)}
                        title={isPreview ? 'Edit' : 'Preview'}
                    >
                        {isPreview ? <Edit3 size={20} /> : <Eye size={20} />}
                    </button>
                    <button
                        className="btn btn-icon btn-ghost"
                        onClick={exportAsPDF}
                        title="Export as PDF"
                    >
                        <Download size={20} />
                    </button>
                    <button
                        className="btn btn-primary btn-sm"
                        onClick={saveNote}
                        disabled={saving}
                    >
                        <Save size={16} />
                        {saving ? 'Saving...' : 'Save'}
                    </button>
                </div>
            </div>

            {/* Toolbar */}
            {!isPreview && (
                <div className="notes-toolbar">
                    <button onClick={() => insertTemplate('# ')}>H1</button>
                    <button onClick={() => insertTemplate('## ')}>H2</button>
                    <button onClick={() => insertTemplate('**bold**')}>B</button>
                    <button onClick={() => insertTemplate('*italic*')}>I</button>
                    <button onClick={() => insertTemplate('- ')}>•</button>
                    <button onClick={() => insertTemplate('1. ')}>1.</button>
                    <button onClick={() => insertTemplate('```\n\n```')}>Code</button>
                    <button onClick={() => insertTemplate('> ')}>Quote</button>
                    <button onClick={() => insertTemplate('---')}>Line</button>
                </div>
            )}

            {/* Content */}
            <div className="notes-content">
                {isPreview ? (
                    <div
                        className="notes-preview"
                        dangerouslySetInnerHTML={{ __html: marked(content) }}
                    />
                ) : (
                    <textarea
                        ref={textareaRef}
                        className="notes-editor"
                        value={content}
                        onChange={handleContentChange}
                        placeholder="Start writing your notes...

Use Markdown formatting:
# Heading 1
## Heading 2
**bold** *italic*
- List item
1. Numbered list
```code block```
> Quote"
                    />
                )}
            </div>

            {/* Status Bar */}
            <div className="notes-status">
                {lastSaved && (
                    <span>Last saved: {lastSaved.toLocaleTimeString()}</span>
                )}
                <span>{content.length} characters</span>
            </div>
        </div>
    );
}

export default Notes;
