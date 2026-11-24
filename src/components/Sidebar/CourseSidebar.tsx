import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  BookOpen,
  FolderPlus,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  FileText,
  UploadCloud,
  CheckCircle2,
  Sparkles,
  Trash2,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Plus,
  Eye,
  Download,
  ExternalLink,
  Search,
  Check,
  Layers,
  GraduationCap,
  Code2,
  ArrowLeft,
  Home,
} from 'lucide-react';
import api, { CourseDto, CourseDocumentDto, ProblemDto, UserStatsDto } from '../../services/api';
import PdfReaderModal from '../PdfReader/PdfReaderModal';
import DeleteCourseModal from '../Modal/DeleteCourseModal';
import DeleteDocumentModal from '../Modal/DeleteDocumentModal';
import { ProblemConfigModal } from '../Modal/ProblemConfigModal';
import { BuildStackLabLogo, BuildStackLabIcon } from '../Brand/BuildStackLabLogo';
import { getPlatformLogoComponent } from '../Brand/UniversityPartnerLogos';

export interface CourseSidebarProps {
  selectedCourseId?: string;
  onSelectCourseId?: (courseId: string) => void;
  onBackToHome?: () => void;
  currentProblemId: string;
  onSelectProblem: (problemId: string) => void;
  userStats?: UserStatsDto | null;
  onProblemsUpdated?: () => void;
  refreshTrigger?: number;
}

export const CourseSidebar: React.FC<CourseSidebarProps> = ({
  selectedCourseId,
  onSelectCourseId,
  onBackToHome,
  currentProblemId,
  onSelectProblem,
  userStats,
  onProblemsUpdated,
  refreshTrigger,
}) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [activeCourseId, setActiveCourseId] = useState<string>(selectedCourseId || '');
  const [courseDocumentsMap, setCourseDocumentsMap] = useState<Record<string, CourseDocumentDto[]>>({});
  const [isLoadingCourses, setIsLoadingCourses] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected PDF document filter state
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  const handleToggleDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  // Reset doc filter when switching active course
  useEffect(() => {
    setSelectedDocIds([]);
  }, [activeCourseId]);

  // Course creation inline modal/state
  const [isCreatingCourse, setIsCreatingCourse] = useState<boolean>(false);
  const [newCourseTitle, setNewCourseTitle] = useState<string>('');
  const [newCoursePlatform, setNewCoursePlatform] = useState<string>('BuildStackLab');
  const [customPlatform, setCustomPlatform] = useState<string>('');

  // Uploading status state
  const [uploadingCourseId, setUploadingCourseId] = useState<string | null>(null);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const targetCourseIdRef = useRef<string | null>(null);

  // PDF reading modal state
  const [readingDoc, setReadingDoc] = useState<{
    doc: CourseDocumentDto;
    courseTitle: string;
    coursePlatform: string;
  } | null>(null);

  // Delete course confirmation modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  // Problem difficulty generation config modal state
  const [configModal, setConfigModal] = useState<{
    isOpen: boolean;
    mode: 'upload' | 'regenerate';
    courseId: string;
    docId?: string;
    documentTitle?: string;
    initialFile?: File | null;
  }>({
    isOpen: false,
    mode: 'upload',
    courseId: '',
  });

  // Synchronize activeCourseId when selectedCourseId prop changes
  useEffect(() => {
    if (selectedCourseId) {
      setActiveCourseId(selectedCourseId);
      fetchDocumentsForCourse(selectedCourseId);
      fetchCourses();
    }
  }, [selectedCourseId]);

  // Load all courses from backend
  const fetchCourses = async () => {
    setIsLoadingCourses(true);
    try {
      const list = await api.getCourses();
      setCourses(list);
      if (list.length > 0) {
        const isCurrentValid = list.some((c) => c.id === activeCourseId);
        if (!isCurrentValid) {
          const fallbackId = (selectedCourseId && list.some((c) => c.id === selectedCourseId))
            ? selectedCourseId
            : list[0].id;
          setActiveCourseId(fallbackId);
          fetchDocumentsForCourse(fallbackId);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch courses:', err);
    } finally {
      setIsLoadingCourses(false);
    }
  };

  // Load documents for a specific course (scoped strictly to ALGORITHMS track)
  const fetchDocumentsForCourse = async (courseId: string) => {
    if (!courseId) return;
    try {
      const docs = await api.getCourseDocuments(courseId, 'ALGORITHMS');
      setCourseDocumentsMap((prev) => ({
        ...prev,
        [courseId]: docs,
      }));
    } catch (err) {
      console.warn(`Failed to fetch documents for course ${courseId}:`, err);
    }
  };

  useEffect(() => {
    fetchCourses();
  }, []);

  useEffect(() => {
    if (activeCourseId) {
      fetchDocumentsForCourse(activeCourseId);
    }
  }, [activeCourseId]);

  // Whenever refreshTrigger changes, refresh courses and documents immediately
  useEffect(() => {
    const targetId = activeCourseId || selectedCourseId;
    fetchCourses();
    if (targetId) {
      fetchDocumentsForCourse(targetId);
    }
  }, [refreshTrigger, selectedCourseId]);

  // If currentProblemId changes, make sure our local courseDocumentsMap is in sync
  useEffect(() => {
    if (activeCourseId && currentProblemId) {
      const docs = courseDocumentsMap[activeCourseId] || [];
      const probs = docs.flatMap((d) => d.problems || []);
      const hasCurrent = probs.some((p) => p.id === currentProblemId);
      if (!hasCurrent) {
        fetchDocumentsForCourse(activeCourseId);
        fetchCourses();
      }
    }
  }, [currentProblemId, activeCourseId]);

  // When switching courses, auto-select the first problem of the new course if current problem isn't part of it
  useEffect(() => {
    if (activeCourseId && courseDocumentsMap[activeCourseId]) {
      const docs = courseDocumentsMap[activeCourseId];
      const probs = docs.flatMap((d) => d.problems || []);
      if (probs.length > 0) {
        const isCurrentInCourse = probs.some((p) => p.id === currentProblemId);
        if (!isCurrentInCourse) {
          onSelectProblem(probs[0].id);
        }
      } else {
        if (currentProblemId) {
          onSelectProblem('');
        }
      }
    }
  }, [activeCourseId, courseDocumentsMap, currentProblemId, onSelectProblem]);

  const handleCourseChange = (newCourseId: string) => {
    setActiveCourseId(newCourseId);
    onSelectCourseId?.(newCourseId);
    fetchDocumentsForCourse(newCourseId);
  };

  const handleCreateCourseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseTitle.trim()) return;

    const resolvedPlatform =
      newCoursePlatform === 'Other'
        ? (customPlatform.trim() || 'Custom Platform')
        : newCoursePlatform;

    try {
      const created = await api.createCourse({
        title: newCourseTitle.trim(),
        platform: resolvedPlatform,
      });
      setNewCourseTitle('');
      setCustomPlatform('');
      setNewCoursePlatform('BuildStackLab');
      setIsCreatingCourse(false);
      await fetchCourses();
      handleCourseChange(created.id);
    } catch (err) {
      console.error('Failed to create course:', err);
    }
  };

  const handleDeleteCurrentCourse = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDeleteModalOpen(true);
  };

  const confirmDeleteCurrentCourse = async () => {
    if (!currentCourse) return;
    try {
      await api.deleteCourse(currentCourse.id);
      const remaining = courses.filter((c) => c.id !== currentCourse.id);
      setCourses(remaining);
      if (remaining.length > 0) {
        handleCourseChange(remaining[0].id);
      } else {
        onBackToHome?.();
      }
      onProblemsUpdated?.();
    } catch (err) {
      console.error('Failed to delete course:', err);
    }
  };

  // Delete Document Modal State
  const [deleteDocModal, setDeleteDocModal] = useState<{
    isOpen: boolean;
    courseId: string;
    docId: string;
    docTitle: string;
  }>({
    isOpen: false,
    courseId: '',
    docId: '',
    docTitle: '',
  });

  const handleDeleteDocument = (courseId: string, docId: string, docTitle: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteDocModal({
      isOpen: true,
      courseId,
      docId,
      docTitle,
    });
  };

  const handleConfirmDeleteDocument = async () => {
    await api.deleteCourseDocument(deleteDocModal.courseId, deleteDocModal.docId);
    await fetchDocumentsForCourse(deleteDocModal.courseId);
    onProblemsUpdated?.();
  };

  const triggerFileUpload = (courseId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    targetCourseIdRef.current = courseId;
    setConfigModal({
      isOpen: true,
      mode: 'upload',
      courseId,
      initialFile: null,
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const courseId = targetCourseIdRef.current || activeCourseId;
    if (file && courseId) {
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        alert('Only PDF files are supported.');
        return;
      }
      setConfigModal({
        isOpen: true,
        mode: 'upload',
        courseId,
        initialFile: file,
      });
    }
  };

  const handleUploadWithCounts = async (
    courseId: string,
    file: File,
    counts: { easyCount: number; mediumCount: number; hardCount: number }
  ) => {
    setUploadingCourseId(courseId);
    setUploadStatusText(`Extracting "${file.name}" & generating ${counts.easyCount + counts.mediumCount + counts.hardCount} AI assignments...`);

    try {
      await api.uploadCourseDocument(courseId, file, undefined, { ...counts, track: 'ALGORITHMS' });
      await fetchDocumentsForCourse(courseId);
      await fetchCourses();
      onProblemsUpdated?.();

      const updatedDocs = await api.getCourseDocuments(courseId, 'ALGORITHMS');
      setCourseDocumentsMap((prev) => ({
        ...prev,
        [courseId]: updatedDocs,
      }));
      const newProbs = updatedDocs.flatMap((d) => d.problems || []);
      if (newProbs.length > 0) {
        onSelectProblem(newProbs[0].id);
      }
    } catch (err) {
      console.error('Upload and AI generation error:', err);
      alert('Failed to process PDF. Please check server logs.');
    } finally {
      setUploadingCourseId(null);
      setUploadStatusText('');
    }
  };

  const [regeneratingDocId, setRegeneratingDocId] = useState<string | null>(null);

  const handleOpenRegenerateModal = (courseId: string, doc: CourseDocumentDto, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfigModal({
      isOpen: true,
      mode: 'regenerate',
      courseId,
      docId: doc.id,
      documentTitle: doc.title,
    });
  };

  const handleRegenerateWithCounts = async (
    courseId: string,
    docId: string,
    counts: { easyCount: number; mediumCount: number; hardCount: number }
  ) => {
    setRegeneratingDocId(docId);
    setUploadingCourseId(courseId);
    setUploadStatusText(`AI Agent is synthesizing ${counts.easyCount + counts.mediumCount + counts.hardCount} assignment problems...`);

    try {
      await api.regenerateDocumentProblems(courseId, docId, { ...counts, track: 'ALGORITHMS' });
      await fetchDocumentsForCourse(courseId);
      await fetchCourses();
      onProblemsUpdated?.();

      const updatedDocs = await api.getCourseDocuments(courseId, 'ALGORITHMS');
      setCourseDocumentsMap((prev) => ({
        ...prev,
        [courseId]: updatedDocs,
      }));
      const newProbs = updatedDocs.flatMap((d) => d.problems || []);
      if (newProbs.length > 0) {
        onSelectProblem(newProbs[0].id);
      }
    } catch (err) {
      console.error('Failed to regenerate problems:', err);
      alert('Failed to regenerate problems. Please try again.');
    } finally {
      setRegeneratingDocId(null);
      setUploadingCourseId(null);
      setUploadStatusText('');
    }
  };

  // Platform badges
  const getPlatformBadgeStyle = (platform: string) => {
    const p = (platform || '').toLowerCase();
    if (p.includes('deeplearning')) {
      return { color: '#4F46E5', bg: '#EEF2FF', border: '#C7D2FE' };
    }
    if (p.includes('mit')) {
      return { color: '#A31F34', bg: '#FEF2F2', border: '#FECACA' };
    }
    if (p.includes('stanford')) {
      return { color: '#8C1515', bg: '#FEF2F2', border: '#FECACA' };
    }
    if (p.includes('harvard')) {
      return { color: '#A51C30', bg: '#FEF2F2', border: '#FECACA' };
    }
    if (p.includes('cmu') || p.includes('carnegie')) {
      return { color: '#C41230', bg: '#FEF2F2', border: '#FECACA' };
    }
    if (p.includes('coursera')) {
      return { color: '#0056D2', bg: '#EFF6FF', border: '#BFDBFE' };
    }
    if (p.includes('custom') || p.includes('pdf')) {
      return { color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' };
    }
    return { color: '#191919', bg: '#F7F6F5', border: '#E3E1DE' };
  };

  // Find active course
  const currentCourse = useMemo(() => {
    return courses.find((c) => c.id === activeCourseId) || courses[0] || null;
  }, [courses, activeCourseId]);

  // Documents for the selected course (scoped strictly to ALGORITHMS track)
  const documents = useMemo(() => {
    if (!currentCourse) return [];
    return (courseDocumentsMap[currentCourse.id] || []).filter(
      (d) => !d.track || d.track.toUpperCase() === 'ALGORITHMS'
    );
  }, [currentCourse, courseDocumentsMap]);

  // Filtered documents by search
  const filteredDocuments = useMemo(() => {
    if (!searchQuery.trim()) return documents;
    const q = searchQuery.toLowerCase();
    return documents.filter((doc) => {
      const matchDocTitle = doc.title.toLowerCase().includes(q);
      const matchProblems = (doc.problems || []).some((p) => p.title.toLowerCase().includes(q));
      return matchDocTitle || matchProblems;
    });
  }, [documents, searchQuery]);

  // Auto-select first problem when document filter is applied and current problem is outside selection
  useEffect(() => {
    if (selectedDocIds.length > 0) {
      const allowedProblems = documents
        .filter((d) => selectedDocIds.includes(d.id))
        .flatMap((d) => d.problems || []);
      if (allowedProblems.length > 0 && !allowedProblems.some((p) => p.id === currentProblemId)) {
        onSelectProblem(allowedProblems[0].id);
      }
    }
  }, [selectedDocIds, documents, currentProblemId, onSelectProblem]);

  const courseProblemCount = useMemo(() => {
    return documents.reduce((sum, d) => sum + (d.problems?.length || d.problemIds?.length || 0), 0);
  }, [documents]);

  // Collapsed Sidebar View
  if (isCollapsed) {
    return (
      <div style={{
        width: '50px',
        backgroundColor: '#FFFFFF',
        borderRight: '1px solid #E2E8F0',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '14px 0',
        gap: '16px',
        userSelect: 'none',
        zIndex: 20,
      }}>
        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          title="Expand Course Panel"
          style={{
            background: '#F7F6F5',
            border: '1px solid #E3E1DE',
            color: '#191919',
            cursor: 'pointer',
            padding: '7px',
            borderRadius: '6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#EAE7E3')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#F7F6F5')}
        >
          <PanelLeftOpen size={16} />
        </button>

        {onBackToHome && (
          <button
            type="button"
            onClick={onBackToHome}
            title="Back to BuildStackLab Home"
            style={{
              background: 'none',
              border: 'none',
              color: '#6B6966',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '6px',
              transition: 'color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
          >
            <Home size={18} />
          </button>
        )}

        <div style={{ width: '24px', height: '1px', backgroundColor: '#E3E1DE' }} />

        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          title={`Course: ${currentCourse?.title || 'Course'}`}
          style={{
            background: 'none',
            border: 'none',
            color: '#6B6966',
            cursor: 'pointer',
            padding: '4px',
            borderRadius: '6px',
            transition: 'color 0.15s',
          }}
        >
          <BuildStackLabIcon size={22} />
        </button>

        <span style={{
          writingMode: 'vertical-rl',
          transform: 'rotate(180deg)',
          fontSize: '10px',
          color: '#000000',
          letterSpacing: '1.5px',
          marginTop: '6px',
          fontWeight: 800,
        }}>
          BUILDSTACKLAB
        </span>
      </div>
    );
  }

  const platformBadge = currentCourse ? getPlatformBadgeStyle(currentCourse.platform) : { color: '#000000', bg: '#F7F6F5', border: '#E3E1DE' };
  const PlatformIcon = currentCourse ? getPlatformLogoComponent(currentCourse.platform) : null;

  // Expanded Sidebar View (Focused on the Selected Course & PDFs Count)
  return (
    <aside style={{
      width: '330px',
      height: '100%',
      maxHeight: '100%',
      minHeight: 0,
      backgroundColor: '#FFFFFF',
      borderRight: '1px solid #E2E8F0',
      display: 'flex',
      flexDirection: 'column',
      userSelect: 'none',
      zIndex: 20,
      overflow: 'hidden',
    }}>
      {/* Hidden file selector */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".pdf,application/pdf"
        style={{ display: 'none' }}
      />

      {/* Top Header: Navigation back to home & Collapse button */}
      <div style={{
        padding: '10px 14px',
        borderBottom: '1px solid #E2E8F0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#FFFFFF',
        flexShrink: 0,
      }}>
        {onBackToHome ? (
          <button
            type="button"
            onClick={onBackToHome}
            title="Return to BuildStackLab Home / All Courses"
            style={{
              background: 'none',
              border: 'none',
              color: '#191919',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 6px',
              borderRadius: '4px',
              transition: 'background-color 0.12s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F7F6F5')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <ChevronLeft size={16} />
            <span>All Courses</span>
          </button>
        ) : (
          <BuildStackLabLogo size={22} showBadge={false} />
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setIsCreatingCourse(!isCreatingCourse)}
            title="Add New Course"
            style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              color: '#475569',
              cursor: 'pointer',
              padding: '3px 8px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
              fontSize: '11px',
              fontWeight: 600,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = '#000000';
              e.currentTarget.style.color = '#000000';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = '#CBD5E1';
              e.currentTarget.style.color = '#475569';
            }}
          >
            <Plus size={11} />
            <span>Course</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCollapsed(true)}
            title="Collapse Sidebar"
            style={{
              background: 'none',
              border: 'none',
              color: '#64748B',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = '#1E293B')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '#64748B')}
          >
            <PanelLeftClose size={16} />
          </button>
        </div>
      </div>

      {/* Selected Course Spotlight & Uploaded PDFs Counter Card */}
      <div style={{
        padding: '12px 14px',
        borderBottom: '1px solid #E2E8F0',
        backgroundColor: '#FFFFFF',
        flexShrink: 0,
      }}>
        {/* Course Dropdown Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <div style={{
            width: '26px',
            height: '26px',
            borderRadius: '6px',
            backgroundColor: '#000000',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}>
            <GraduationCap size={15} color="#FFFFFF" />
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
              <span style={{
                fontSize: '10px',
                fontWeight: 700,
                color: platformBadge.color,
                backgroundColor: platformBadge.bg,
                border: `1px solid ${platformBadge.border}`,
                padding: '2px 6px',
                borderRadius: '3px',
                textTransform: 'uppercase',
                letterSpacing: '0.3px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}>
                {PlatformIcon && <PlatformIcon size={11} />}
                <span>{currentCourse?.platform || 'BuildStackLab'}</span>
              </span>

              {currentCourse && (
                <button
                  type="button"
                  onClick={handleDeleteCurrentCourse}
                  title="Delete this course"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#94A3B8',
                    cursor: 'pointer',
                    padding: '2px',
                    borderRadius: '4px',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = '#DC2626')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>

            {/* Switch Course Dropdown */}
            {courses.length > 1 ? (
              <select
                value={currentCourse?.id || ''}
                onChange={(e) => handleCourseChange(e.target.value)}
                style={{
                  width: '100%',
                  marginTop: '4px',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  borderRadius: '4px',
                  padding: '4px 6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#0F172A',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            ) : (
              <div style={{
                fontSize: '13px',
                fontWeight: 800,
                color: '#0F172A',
                marginTop: '3px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}>
                {currentCourse?.title || 'My Enrolled Course'}
              </div>
            )}
          </div>
        </div>

        {/* PROMINENT METRIC: No of PDFs Uploaded & Assignment Count */}
        <div style={{
          backgroundColor: '#F7F6F5',
          border: '1px solid #E3E1DE',
          borderRadius: '8px',
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginTop: '6px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '6px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              <FileText size={16} color="#000000" />
            </div>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#191919' }}>
                {documents.length} {documents.length === 1 ? 'PDF Uploaded' : 'PDFs Uploaded'}
              </div>
              <div style={{ fontSize: '11px', color: '#6B6966', fontWeight: 500 }}>
                {courseProblemCount} {courseProblemCount === 1 ? 'Assignment' : 'Assignments'} generated
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => currentCourse && triggerFileUpload(currentCourse.id)}
            title="Upload another PDF for this course"
            style={{
              backgroundColor: '#000000',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '5px',
              padding: '6px 10px',
              fontSize: '11px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              cursor: 'pointer',
              transition: 'background-color 0.12s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#262626')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#000000')}
          >
            <UploadCloud size={13} />
            <span>+ PDF</span>
          </button>
        </div>
      </div>

      {/* Quick Search within this course */}
      <div style={{
        padding: '8px 12px',
        borderBottom: '1px solid #F1F5F9',
        backgroundColor: '#F8FAFC',
        flexShrink: 0,
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          backgroundColor: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '5px',
          padding: '4px 8px',
          boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
        }}>
          <Search size={13} color="#64748B" style={{ flexShrink: 0 }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes, concepts, assignments..."
            style={{
              width: '100%',
              backgroundColor: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: '11px',
              color: '#1E293B',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', padding: '1px' }}
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Inline Create Course Form */}
      {isCreatingCourse && (
        <form
          onSubmit={handleCreateCourseSubmit}
          style={{
            padding: '12px 14px',
            backgroundColor: '#F7F6F5',
            borderBottom: '1px solid #E3E1DE',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#191919', textTransform: 'uppercase' }}>
              Add New Course
            </span>
            <button
              type="button"
              onClick={() => {
                setIsCreatingCourse(false);
                setNewCourseTitle('');
                setCustomPlatform('');
                setNewCoursePlatform('BuildStackLab');
              }}
              style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer', padding: '2px' }}
            >
              <X size={13} />
            </button>
          </div>

          <input
            type="text"
            value={newCourseTitle}
            onChange={(e) => setNewCourseTitle(e.target.value)}
            placeholder="Course Name (e.g. Graph Algorithms)"
            autoFocus
            style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '4px',
              padding: '6px 8px',
              fontSize: '11px',
              color: '#191919',
              outline: 'none',
            }}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', gap: '6px' }}>
              <select
                value={newCoursePlatform}
                onChange={(e) => {
                  setNewCoursePlatform(e.target.value);
                  if (e.target.value !== 'Other') {
                    setCustomPlatform('');
                  }
                }}
                style={{
                  flex: 1,
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  borderRadius: '4px',
                  padding: '5px 6px',
                  fontSize: '11px',
                  color: '#191919',
                  outline: 'none',
                }}
              >
                <option value="BuildStackLab">BuildStackLab</option>
                <option value="MIT OpenCourseWare">MIT OpenCourseWare</option>
                <option value="Stanford Online">Stanford Online</option>
                <option value="Coursera">Coursera</option>
                <option value="DeepLearning.AI">DeepLearning.AI</option>
                <option value="Harvard University">Harvard University</option>
                <option value="CMU Database Group">CMU Database Group</option>
                <option value="Custom PDF Uploads">Custom PDF Uploads</option>
                <option value="Udemy">Udemy</option>
                <option value="Other">Other</option>
              </select>
              <button
                type="submit"
                style={{
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '5px 12px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Create
              </button>
            </div>

            {newCoursePlatform === 'Other' && (
              <input
                type="text"
                value={customPlatform}
                onChange={(e) => setCustomPlatform(e.target.value)}
                placeholder="Platform / University name"
                autoFocus
                required
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  borderRadius: '4px',
                  padding: '5px 8px',
                  fontSize: '11px',
                  color: '#191919',
                  outline: 'none',
                }}
              />
            )}
          </div>
        </form>
      )}

      {/* Global AI Generating Status Banner */}
      {uploadingCourseId && (
        <div style={{
          padding: '9px 12px',
          backgroundColor: '#F7F6F5',
          borderBottom: '1px solid #E3E1DE',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '11px',
          color: '#191919',
          flexShrink: 0,
        }}>
          <Sparkles size={14} className="animate-spin" color="#000000" style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
            {uploadStatusText}
          </span>
        </div>
      )}

      {/* Syllabus Content: Uploaded PDFs & Derived Programming Assignments */}
      <div
        className="sidebar-scroll"
        style={{
          flex: '1 1 auto',
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          WebkitOverflowScrolling: 'touch',
          padding: '12px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          backgroundColor: '#F7F6F5',
        }}
      >
        {/* Active PDF Document Filter Notification Banner */}
        {selectedDocIds.length > 0 && (
          <div
            style={{
              padding: '6px 10px',
              backgroundColor: '#FFFFFF',
              borderRadius: '6px',
              border: '1px solid #E3E1DE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              fontSize: '11px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', overflow: 'hidden', minWidth: 0 }}>
              <span
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  backgroundColor: '#000000',
                  flexShrink: 0,
                }}
              />
              <span style={{ fontWeight: 600, color: '#191919', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                Filtered: {selectedDocIds.length === 1 ? documents.find((d) => selectedDocIds.includes(d.id))?.title : `${selectedDocIds.length} PDFs`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDocIds([])}
              style={{
                background: '#F7F6F5',
                border: '1px solid #E3E1DE',
                color: '#191919',
                fontWeight: 700,
                fontSize: '10px',
                cursor: 'pointer',
                padding: '2px 7px',
                borderRadius: '4px',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#000000';
                e.currentTarget.style.color = '#FFFFFF';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#F7F6F5';
                e.currentTarget.style.color = '#191919';
              }}
            >
              Show All
            </button>
          </div>
        )}

        {filteredDocuments.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '30px 14px',
            backgroundColor: '#FFFFFF',
            border: '2px dashed #CBD5E1',
            borderRadius: '8px',
          }}>
            {searchQuery ? (
              <span style={{ fontSize: '12px', color: '#64748B' }}>
                No materials match "{searchQuery}"
              </span>
            ) : (
              <div>
                <UploadCloud size={28} color="#000000" style={{ marginBottom: '8px' }} />
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#191919', marginBottom: '4px' }}>
                  No PDFs Uploaded Yet
                </div>
                <div style={{ fontSize: '11px', color: '#6B6966', lineHeight: '1.4', marginBottom: '12px' }}>
                  Upload your lecture notes or study guide PDF to generate BuildStackLab programming assignments.
                </div>
                <button
                  type="button"
                  onClick={() => currentCourse && triggerFileUpload(currentCourse.id)}
                  style={{
                    backgroundColor: '#000000',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '5px',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <UploadCloud size={14} />
                  <span>Upload PDF Now</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          filteredDocuments.map((doc, docIdx) => {
            const docProblems = doc.problems || [];
            const isDocChecked = selectedDocIds.includes(doc.id);
            const isFilterActive = selectedDocIds.length > 0;
            const shouldShowProblems = !isFilterActive || isDocChecked;

            return (
              <div
                key={doc.id}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: isDocChecked ? '1.5px solid #000000' : '1px solid #E3E1DE',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  boxShadow: 'none',
                  transition: 'all 0.15s ease',
                  opacity: isFilterActive && !isDocChecked ? 0.65 : 1,
                }}
              >
                {/* PDF Document Header Card */}
                <div style={{
                  padding: '10px 12px',
                  backgroundColor: '#FFFFFF',
                  borderBottom: docProblems.length > 0 && shouldShowProblems ? '1px solid #F1F5F9' : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}>
                  <div
                    onClick={() => currentCourse && setReadingDoc({ doc, courseTitle: currentCourse.title, coursePlatform: currentCourse.platform })}
                    title={`Click to read "${doc.title}" PDF`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      overflow: 'hidden',
                      cursor: 'pointer',
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isDocChecked}
                      onChange={(e) => {
                        e.stopPropagation();
                        handleToggleDoc(doc.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      title={isDocChecked ? "Uncheck to show all PDFs" : `Filter to only show assignments from "${doc.title}"`}
                      style={{
                        width: '14px',
                        height: '14px',
                        accentColor: '#000000',
                        cursor: 'pointer',
                        flexShrink: 0,
                        margin: 0,
                      }}
                    />

                    <div style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '4px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FEE2E2',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                      <FileText size={14} color="#DC2626" />
                    </div>

                    <div style={{ overflow: 'hidden', minWidth: 0 }}>
                      <div style={{ fontSize: '9px', fontWeight: 700, color: '#DC2626', textTransform: 'uppercase' }}>
                        PDF Note #{docIdx + 1}
                      </div>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#191919',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          display: 'block',
                        }}
                      >
                        {doc.title}
                      </span>
                    </div>
                  </div>

                  {/* Actions for this PDF */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '3px', flexShrink: 0 }}>
                    {/* Read PDF in Modal */}
                    <button
                      type="button"
                      onClick={() => currentCourse && setReadingDoc({ doc, courseTitle: currentCourse.title, coursePlatform: currentCourse.platform })}
                      title="Read PDF in viewer"
                      style={{
                        background: '#F7F6F5',
                        border: '1px solid #E3E1DE',
                        color: '#191919',
                        cursor: 'pointer',
                        padding: '3px 7px',
                        borderRadius: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        fontSize: '11px',
                        fontWeight: 600,
                        gap: '3px',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#EAE7E3')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#F7F6F5')}
                    >
                      <Eye size={12} />
                      <span>Read</span>
                    </button>

                    {/* Download PDF link */}
                    <a
                      href={currentCourse ? api.getDocumentFileUrl(currentCourse.id, doc.id, true) : '#'}
                      download={doc.filename || `${doc.title}.pdf`}
                      title="Download PDF file"
                      style={{
                        background: '#F1F5F9',
                        border: '1px solid #CBD5E1',
                        color: '#475569',
                        cursor: 'pointer',
                        padding: '3px 6px',
                        borderRadius: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        textDecoration: 'none',
                        fontSize: '11px',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#E2E8F0')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#F1F5F9')}
                    >
                      <Download size={12} />
                    </a>

                    {/* Regenerate AI Problems with Difficulty Mix */}
                    <button
                      type="button"
                      onClick={(e) => currentCourse && handleOpenRegenerateModal(currentCourse.id, doc, e)}
                      title="Configure & regenerate problems with AI"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        padding: '3px',
                        borderRadius: '4px',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
                      onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
                    >
                      <RefreshCw size={12} className={regeneratingDocId === doc.id ? 'animate-spin' : ''} />
                    </button>
                    {/* Delete PDF Document and its problems */}
                    <button
                      type="button"
                      onClick={(e) => currentCourse && handleDeleteDocument(currentCourse.id, doc.id, doc.title, e)}
                      title="Delete this PDF note and its generated problems"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        padding: '3px',
                        borderRadius: '4px',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = '#DC2626')}
                      onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Programming Assignments under this PDF */}
                {!shouldShowProblems ? (
                  <div
                    onClick={() => handleToggleDoc(doc.id)}
                    style={{
                      padding: '7px 12px',
                      backgroundColor: '#F7F6F5',
                      fontSize: '11px',
                      color: '#6B6966',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>{docProblems.length} assignments hidden</span>
                    <span style={{ color: '#000000', fontWeight: 600 }}>Check to show</span>
                  </div>
                ) : (
                  <div style={{
                    padding: '8px 10px',
                    backgroundColor: '#F7F6F5',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                  }}>
                    <div style={{ fontSize: '10px', fontWeight: 700, color: '#6B6966', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '2px', paddingLeft: '4px' }}>
                      Assignments ({docProblems.length})
                    </div>

                    {docProblems.length > 0 ? (
                      docProblems.map((prob) => {
                        const isSelected = prob.id === currentProblemId;
                        const isSolved = userStats?.solvedProblemIds?.includes(prob.id);
                        const diff = (prob.difficulty || '').toUpperCase();
                        const isEasy = diff === 'EASY';
                        const isHard = diff === 'HARD';
                        const diffColor = isEasy ? '#059669' : (isHard ? '#DC2626' : '#D97706');
                        const diffBg = isEasy ? '#ECFDF5' : (isHard ? '#FEF2F2' : '#FFFBEB');
                        const diffBorder = isEasy ? '#A7F3D0' : (isHard ? '#FECACA' : '#FDE68A');
                        const diffLabel = isEasy ? 'Easy' : (isHard ? 'Hard' : 'Med');

                        return (
                          <div
                            key={prob.id}
                            onClick={() => onSelectProblem(prob.id)}
                            title={`Solve Assignment: ${prob.title}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '6px 8px',
                              borderRadius: '5px',
                              backgroundColor: isSelected ? '#FFFFFF' : 'transparent',
                              border: isSelected ? '1px solid #E3E1DE' : '1px solid transparent',
                              borderLeft: isSelected ? '3px solid #000000' : '3px solid transparent',
                              cursor: 'pointer',
                              transition: 'all 0.12s ease',
                            }}
                            onMouseEnter={(e) => {
                              if (!isSelected) e.currentTarget.style.backgroundColor = '#EAE7E3';
                            }}
                            onMouseLeave={(e) => {
                              if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', minWidth: 0 }}>
                              <Code2 size={13} color={isSelected ? '#000000' : '#6B6966'} style={{ flexShrink: 0 }} />

                              <span style={{
                                fontSize: '9px',
                                fontWeight: 700,
                                color: diffColor,
                                backgroundColor: diffBg,
                                border: `1px solid ${diffBorder}`,
                                padding: '1px 4px',
                                borderRadius: '3px',
                                textTransform: 'uppercase',
                                flexShrink: 0,
                              }}>
                                {diffLabel}
                              </span>

                              <span style={{
                                fontSize: '12px',
                                color: isSelected ? '#000000' : '#191919',
                                fontWeight: isSelected ? 700 : 500,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}>
                                {prob.title}
                              </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                              {isSolved && (
                                <CheckCircle2 size={13} color="#10B981" />
                              )}
                              <ChevronRight size={13} color={isSelected ? '#000000' : '#6B6966'} />
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div style={{ fontSize: '11px', color: '#6B6966', fontStyle: 'italic', paddingLeft: '4px' }}>
                        No assignments synthesized yet.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Coursera Footer Bar */}
      <div style={{
        padding: '10px 14px',
        borderTop: '1px solid #E2E8F0',
        backgroundColor: '#FFFFFF',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: '11px',
        color: '#64748B',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            backgroundColor: '#10B981',
            boxShadow: '0 0 6px #10B981',
          }} />
          <span style={{ color: '#0F172A', fontWeight: 600 }}>Workspace Active</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>{courseProblemCount} {courseProblemCount === 1 ? 'Assignment' : 'Assignments'}</span>
          <button
            type="button"
            onClick={() => activeCourseId && fetchDocumentsForCourse(activeCourseId)}
            title="Refresh Syllabus"
            style={{
              background: 'none',
              border: 'none',
              color: '#64748B',
              cursor: 'pointer',
              padding: '2px',
              display: 'flex',
              alignItems: 'center',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '#64748B')}
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      {/* PDF Reader & Download Modal */}
      <PdfReaderModal
        isOpen={Boolean(readingDoc)}
        onClose={() => setReadingDoc(null)}
        document={readingDoc?.doc || null}
        courseTitle={readingDoc?.courseTitle}
        coursePlatform={readingDoc?.coursePlatform}
      />

      {/* Delete Course Confirmation Modal */}
      <DeleteCourseModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={confirmDeleteCurrentCourse}
        courseTitle={currentCourse?.title}
      />

      {/* Delete PDF Document Confirmation Modal */}
      <DeleteDocumentModal
        isOpen={deleteDocModal.isOpen}
        onClose={() => setDeleteDocModal({ isOpen: false, courseId: '', docId: '', docTitle: '' })}
        onConfirm={handleConfirmDeleteDocument}
        documentTitle={deleteDocModal.docTitle}
        trackName={currentCourse?.title}
      />

      {/* Problem Difficulty Mix Configuration Modal */}
      <ProblemConfigModal
        isOpen={configModal.isOpen}
        onClose={() => setConfigModal((prev) => ({ ...prev, isOpen: false }))}
        mode={configModal.mode}
        courseTitle={currentCourse?.title}
        documentTitle={configModal.documentTitle}
        initialFile={configModal.initialFile}
        onConfirm={async (counts, file) => {
          if (configModal.mode === 'upload' && file) {
            await handleUploadWithCounts(configModal.courseId, file, counts);
          } else if (configModal.mode === 'regenerate' && configModal.docId) {
            await handleRegenerateWithCounts(configModal.courseId, configModal.docId, counts);
          }
        }}
      />
    </aside>
  );
};

export default CourseSidebar;
