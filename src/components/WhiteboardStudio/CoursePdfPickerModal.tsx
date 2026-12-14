import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, FileText, Loader2, Search, X } from 'lucide-react';
import api, { type CourseDocumentDto, type CourseDto } from '../../services/api';

interface CoursePdfPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectFile: (file: File) => Promise<void> | void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Modal allowing users to browse their courses and attach a course PDF/document
 * directly into the AI Whiteboard composer.
 */
export const CoursePdfPickerModal: React.FC<CoursePdfPickerModalProps> = ({
  isOpen,
  onClose,
  onSelectFile,
}) => {
  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [docsByCourse, setDocsByCourse] = useState<Record<string, CourseDocumentDto[]>>({});
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCourseDocuments = (courseId: string) => {
    if (docsByCourse[courseId]) return;
    setErrorMsg(null);
    setLoadingDocs(true);
    void api
      .getCourseDocuments(courseId)
      .then((docs) => {
        setDocsByCourse((prev) => ({
          ...prev,
          [courseId]: Array.isArray(docs) ? docs : [],
        }));
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load course documents.');
      })
      .finally(() => {
        setLoadingDocs(false);
      });
  };

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void api
      .getCourses()
      .then((list) => {
        if (cancelled) return;
        const safeList = Array.isArray(list) ? list : [];
        setCourses(safeList);
        const firstId = safeList[0]?.id ?? null;
        setSelectedCourseId(firstId);
        if (firstId) {
          setLoadingDocs(true);
          void api
            .getCourseDocuments(firstId)
            .then((docs) => {
              if (cancelled) return;
              setDocsByCourse((prev) => ({
                ...prev,
                [firstId]: Array.isArray(docs) ? docs : [],
              }));
            })
            .catch((err) => {
              if (!cancelled) {
                setErrorMsg(err instanceof Error ? err.message : 'Failed to load course documents.');
              }
            })
            .finally(() => {
              if (!cancelled) setLoadingDocs(false);
            });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load courses.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCourses(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !downloadingDocId) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, downloadingDocId, onClose]);

  const currentDocs = useMemo(() => {
    if (!selectedCourseId) return [];
    const list = docsByCourse[selectedCourseId] ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((doc) => {
      const title = (doc.title || '').toLowerCase();
      const filename = (doc.filename || '').toLowerCase();
      const track = (doc.track || '').toLowerCase();
      return title.includes(q) || filename.includes(q) || track.includes(q);
    });
  }, [selectedCourseId, docsByCourse, searchQuery]);

  if (!isOpen) return null;

  const handlePickDocument = async (doc: CourseDocumentDto) => {
    if (!selectedCourseId || downloadingDocId) return;
    setErrorMsg(null);
    setDownloadingDocId(doc.id);
    try {
      const url = api.getDocumentFileUrl(selectedCourseId, doc.id);
      const blob = await api.fetchAuthorizedBlob(url);
      const rawName = doc.filename || doc.title || 'course-document.pdf';
      const contentType = blob.type || 'application/pdf';
      const hasExtension = /\.[a-z0-9]{2,5}$/i.test(rawName);
      const fileName = !hasExtension && contentType === 'application/pdf' ? `${rawName}.pdf` : rawName;
      const file = new File([blob], fileName, { type: contentType });
      await onSelectFile(file);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load this course document.');
    } finally {
      setDownloadingDocId(null);
    }
  };

  return (
    <div
      className="bsl-modal-backdrop"
      onClick={() => {
        if (!downloadingDocId) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-pdf-picker-title"
    >
      <div
        className="bsl-modal-card"
        style={{
          width: 'min(760px, 100%)',
          maxWidth: '760px',
          maxHeight: '82vh',
          borderRadius: '14px',
          padding: '18px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BookOpen size={17} color="#191919" />
            <h2 id="course-pdf-picker-title" style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#191919' }}>
              Select PDF from Courses
            </h2>
          </div>
          <button
            type="button"
            className="bsl-modal-close"
            disabled={Boolean(downloadingDocId)}
            onClick={onClose}
            aria-label="Close course PDF picker"
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ position: 'relative' }}>
          <Search
            size={14}
            color="#6B6966"
            style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
          />
          <input
            type="text"
            className="bsl-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter documents by title, filename, or track..."
            aria-label="Filter course documents"
            style={{ width: '100%', paddingLeft: '32px', fontSize: '13px' }}
          />
        </div>

        {errorMsg && (
          <div className="bsl-banner bsl-banner--danger" role="alert" style={{ fontSize: '12px' }}>
            {errorMsg}
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(180px, 230px) 1fr',
            gap: '12px',
            minHeight: '280px',
            maxHeight: '420px',
            overflow: 'hidden',
          }}
        >
          {/* Course List */}
          <div
            style={{
              border: '1px solid rgba(55, 53, 47, 0.12)',
              borderRadius: '10px',
              overflowY: 'auto',
              padding: '6px',
              background: '#FBFBF9',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 600, color: '#6B6966', padding: '4px 8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Courses
            </div>
            {loadingCourses ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '12px 8px', fontSize: '12px', color: '#6B6966' }}>
                <Loader2 size={14} className="animate-spin" />
                <span>Loading courses…</span>
              </div>
            ) : courses.length === 0 ? (
              <div style={{ padding: '12px 8px', fontSize: '12px', color: '#6B6966' }}>
                No courses found.
              </div>
            ) : (
              courses.map((course) => {
                const isSelected = course.id === selectedCourseId;
                return (
                  <button
                    key={course.id}
                    type="button"
                    disabled={Boolean(downloadingDocId)}
                    onClick={() => {
                      setSelectedCourseId(course.id);
                      loadCourseDocuments(course.id);
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: isSelected ? '1px solid rgba(25, 25, 25, 0.22)' : '1px solid transparent',
                      background: isSelected ? '#FFFFFF' : 'transparent',
                      boxShadow: isSelected ? '0 1px 3px rgba(15, 23, 42, 0.06)' : 'none',
                      cursor: downloadingDocId ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                  >
                    <span style={{ fontSize: '13px', fontWeight: isSelected ? 600 : 500, color: '#191919', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {course.title}
                    </span>
                    <span style={{ fontSize: '11px', color: '#6B6966' }}>
                      {course.platform || 'Course'}
                      {typeof course.documentCount === 'number' ? ` · ${course.documentCount} docs` : ''}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Document List */}
          <div
            style={{
              border: '1px solid rgba(55, 53, 47, 0.12)',
              borderRadius: '10px',
              overflowY: 'auto',
              padding: '6px',
              background: '#FFFFFF',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 600, color: '#6B6966', padding: '4px 8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Documents
            </div>
            {!selectedCourseId ? (
              <div style={{ padding: '16px 10px', fontSize: '12px', color: '#6B6966' }}>
                Select a course to view its documents.
              </div>
            ) : loadingDocs ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '16px 10px', fontSize: '12px', color: '#6B6966' }}>
                <Loader2 size={14} className="animate-spin" />
                <span>Loading documents…</span>
              </div>
            ) : currentDocs.length === 0 ? (
              <div style={{ padding: '16px 10px', fontSize: '12px', color: '#6B6966' }}>
                {searchQuery.trim() ? 'No documents match your filter.' : 'No documents uploaded in this course yet.'}
              </div>
            ) : (
              currentDocs.map((doc) => {
                const isDownloading = downloadingDocId === doc.id;
                const sizeLabel = formatBytes(doc.fileSize);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    disabled={Boolean(downloadingDocId)}
                    onClick={() => void handlePickDocument(doc)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      width: '100%',
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: '8px',
                      border: '1px solid rgba(55, 53, 47, 0.08)',
                      background: isDownloading ? '#F6F5F2' : '#FFFFFF',
                      cursor: downloadingDocId ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1 }}>
                      {isDownloading ? (
                        <Loader2 size={15} className="animate-spin" color="#191919" style={{ flexShrink: 0 }} />
                      ) : (
                        <FileText size={15} color="#DC2626" style={{ flexShrink: 0 }} />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#191919', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {doc.title || doc.filename}
                        </div>
                        <div style={{ fontSize: '11px', color: '#6B6966', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {doc.filename}
                          {sizeLabel ? ` · ${sizeLabel}` : ''}
                          {doc.track ? ` · ${doc.track}` : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      className="wb-studio-header-pill"
                      style={{ flexShrink: 0, fontSize: '11px', padding: '4px 10px' }}
                    >
                      {isDownloading ? 'Loading…' : 'Use PDF'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CoursePdfPickerModal;
