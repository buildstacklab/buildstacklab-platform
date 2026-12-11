import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  GraduationCap,
  BookOpen,
  FileText,
  CheckCircle2,
  Plus,
  Search,
  ArrowRight,
  Trash2,
  Pencil,
  Code2,
  X,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Video,
} from 'lucide-react';
import api, { CourseDto, CoursePageDto, UserStatsDto } from '../../services/api';
import { useSavedWhiteboards } from '../../hooks/useSavedWhiteboards';
import { SavedWhiteboardLibrary } from '../WhiteboardLibrary/SavedWhiteboardLibrary';
import DeleteCourseModal from '../Modal/DeleteCourseModal';
import CourseFormModal from '../Modal/CourseFormModal';
import UserMenu from '../Common/UserMenu';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import { getPlatformLogoComponent, getPlatformBannerGradient } from '../../utils/platformPartners';

interface CourseraHomePageProps {
  onSelectCourse: (courseId: string) => void;
  onOpenWhiteboardStudio?: () => void;
  userStats?: UserStatsDto | null;
  onRefreshStats?: () => void;
  onCoursesChanged?: () => void;
}

const PAGE_SIZE = 5;
const SEARCH_DEBOUNCE_MS = 250;

export const CourseraHomePage: React.FC<CourseraHomePageProps> = ({
  onSelectCourse,
  onOpenWhiteboardStudio,
  onRefreshStats,
  onCoursesChanged,
}) => {
  const [courseToDelete, setCourseToDelete] = useState<CourseDto | null>(null);

  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [page, setPage] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPdfs, setTotalPdfs] = useState<number>(0);
  const [totalAssignments, setTotalAssignments] = useState<number>(0);
  const [totalSolved, setTotalSolved] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');
  const [homeTab, setHomeTab] = useState<'courses' | 'whiteboards'>('courses');
  const savedWhiteboards = useSavedWhiteboards();
  const latestRequestIdRef = useRef<number>(0);
  const searchTimerRef = useRef<number | null>(null);
  const activeQueryRef = useRef<string>('');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Course Creation / Editing Modal State
  const [courseModalState, setCourseModalState] = useState<{
    isOpen: boolean;
    course: CourseDto | null;
  }>({ isOpen: false, course: null });

  const applyPageResult = useCallback((result: CoursePageDto) => {
    setCourses(result.items);
    setPage(result.page);
    setTotalPages(result.totalPages);
    setTotalItems(result.totalItems);
    setTotalPdfs(result.totalPdfs);
    setTotalAssignments(result.totalAssignments);
    setTotalSolved(result.totalSolved);
  }, []);

  const fetchCoursesPage = useCallback(
    async (targetPage: number, query: string) => {
      const requestId = ++latestRequestIdRef.current;
      setIsLoading(true);
      try {
        const result = await api.getCoursesPaged({
          page: Math.max(0, targetPage),
          size: PAGE_SIZE,
          q: query || undefined,
        });
        if (requestId === latestRequestIdRef.current) {
          applyPageResult(result);
        }
      } catch (err) {
        if (requestId === latestRequestIdRef.current) {
          console.warn('Failed to load courses on home page:', err);
        }
      } finally {
        if (requestId === latestRequestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [applyPageResult]
  );

  useEffect(() => {
    let cancelled = false;
    const requestId = ++latestRequestIdRef.current;
    api
      .getCoursesPaged({ page: 0, size: PAGE_SIZE })
      .then((result) => {
        if (!cancelled && requestId === latestRequestIdRef.current) {
          applyPageResult(result);
        }
      })
      .catch((err) => {
        if (!cancelled && requestId === latestRequestIdRef.current) {
          console.warn('Failed to load courses on home page:', err);
        }
      })
      .finally(() => {
        if (!cancelled && requestId === latestRequestIdRef.current) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (searchTimerRef.current !== null) {
        window.clearTimeout(searchTimerRef.current);
      }
    };
  }, [applyPageResult]);

  const handleSearchChange = (nextValue: string, forceCourseSync = false) => {
    setSearchQuery(nextValue);
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    if (homeTab === 'whiteboards' && !forceCourseSync) {
      return;
    }

    const trimmed = nextValue.trim();
    if (!trimmed) {
      if (activeQueryRef.current !== '') {
        activeQueryRef.current = '';
        setActiveQuery('');
        void fetchCoursesPage(0, '');
      }
      return;
    }

    searchTimerRef.current = window.setTimeout(() => {
      searchTimerRef.current = null;
      if (trimmed !== activeQueryRef.current) {
        activeQueryRef.current = trimmed;
        setActiveQuery(trimmed);
        void fetchCoursesPage(0, trimmed);
      }
    }, SEARCH_DEBOUNCE_MS);
  };

  const goToPage = (targetPage: number) => {
    void fetchCoursesPage(targetPage, activeQueryRef.current);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCreateModal = () => {
    setCourseModalState({ isOpen: true, course: null });
  };

  const handleEditCourse = (course: CourseDto, e: React.MouseEvent) => {
    e.stopPropagation();
    setCourseModalState({ isOpen: true, course });
  };

  const handleCloseCourseModal = () => {
    setCourseModalState({ isOpen: false, course: null });
  };

  const handleSubmitCourseModal = async (data: { title: string; platform: string }) => {
    if (courseModalState.course) {
      const updated = await api.updateCourse(courseModalState.course.id, data);
      setCourses((prev) =>
        prev.map((c) =>
          c.id === updated.id
            ? {
                ...c,
                ...updated,
                documentCount: updated.documentCount ?? c.documentCount,
                problemCount: updated.problemCount ?? c.problemCount,
                solvedCount: updated.solvedCount ?? c.solvedCount,
              }
            : c
        )
      );
      onCoursesChanged?.();
      return;
    }

    const created = await api.createCourse(data);
    onCoursesChanged?.();
    await fetchCoursesPage(0, activeQueryRef.current);
    onSelectCourse(created.id);
  };

  // Open delete course confirmation modal
  const handleDeleteCourse = (course: CourseDto, e: React.MouseEvent) => {
    e.stopPropagation();
    setCourseToDelete(course);
  };

  const confirmDeleteCourse = async () => {
    if (!courseToDelete) return;
    try {
      await api.deleteCourse(courseToDelete.id);
      const nextPageAfterDelete = courses.length === 1 && page > 0 ? page - 1 : page;
      await fetchCoursesPage(nextPageAfterDelete, activeQueryRef.current);
      onCoursesChanged?.();
      onRefreshStats?.();
    } catch (err) {
      console.error('Failed to delete course:', err);
    }
  };

  const overallMasteryPercent = useMemo(() => {
    if (totalAssignments === 0) return 0;
    return Math.min(100, Math.round((totalSolved / totalAssignments) * 100));
  }, [totalSolved, totalAssignments]);

  return (
    <div
      ref={scrollContainerRef}
      className="coursera-home-scroll"
      style={{
        height: '100vh',
        maxHeight: '100vh',
        width: '100%',
        overflowY: 'auto',
        overflowX: 'hidden',
        backgroundColor: '#F7F6F5',
        color: '#191919',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        WebkitOverflowScrolling: 'touch',
      }}
    >
      <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* 1. BuildStackLab Home Navbar */}
      <header style={{
        backgroundColor: '#FFFFFF',
        borderBottom: '1px solid #E3E1DE',
        padding: '0 32px',
        height: '60px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 40,
        boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '28px' }}>
          {/* BuildStackLab Brand Logo */}
          <BuildStackLabLogo size={28} showBadge={false} />

          {/* Navigation Links */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                setHomeTab('courses');
                if (searchQuery.trim() !== activeQueryRef.current) {
                  handleSearchChange(searchQuery, true);
                }
              }}
              style={{
                background: 'none',
                border: 'none',
                borderBottom: homeTab === 'courses' ? '2px solid #000000' : '2px solid transparent',
                color: homeTab === 'courses' ? '#000000' : '#6B6966',
                padding: '18px 12px 16px',
                fontSize: '13px',
                fontWeight: homeTab === 'courses' ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              My Learning
            </button>
            <button
              type="button"
              onClick={() => setHomeTab('whiteboards')}
              style={{
                background: 'none',
                border: 'none',
                borderBottom: homeTab === 'whiteboards' ? '2px solid #000000' : '2px solid transparent',
                color: homeTab === 'whiteboards' ? '#000000' : '#6B6966',
                padding: '18px 12px 16px',
                fontSize: '13px',
                fontWeight: homeTab === 'whiteboards' ? 600 : 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Video size={14} />
              <span>Whiteboards</span>
              {savedWhiteboards.items.length > 0 && (
                <span style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  backgroundColor: homeTab === 'whiteboards' ? '#000000' : '#F0EEEB',
                  color: homeTab === 'whiteboards' ? '#FFFFFF' : '#191919',
                  borderRadius: '99px',
                  padding: '1px 6px',
                }}>
                  {savedWhiteboards.items.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleOpenCreateModal}
              style={{
                background: 'none',
                border: 'none',
                color: '#6B6966',
                padding: '18px 12px 16px',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'color 0.15s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
            >
              + Add Course
            </button>
            {onOpenWhiteboardStudio && (
              <button
                type="button"
                onClick={onOpenWhiteboardStudio}
                style={{
                  backgroundColor: '#FFFBEB',
                  color: '#92400E',
                  border: '1px solid #FDE68A',
                  borderRadius: '99px',
                  padding: '6px 13px',
                  marginLeft: '6px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Sparkles size={13} color="#D97706" />
                <span>AI Whiteboard</span>
              </button>
            )}
          </nav>
        </div>

        {/* Right Search & Profile */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: '#F7F6F5',
            border: '1px solid #E3E1DE',
            borderRadius: '6px',
            padding: '6px 12px',
            width: '280px',
          }}>
            <Search size={14} color="#8A8784" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={homeTab === 'whiteboards' ? 'Search saved whiteboards...' : 'Search courses or topics...'}
              style={{
                width: '100%',
                backgroundColor: 'transparent',
                border: 'none',
                outline: 'none',
                fontSize: '12px',
                color: '#191919',
                fontFamily: "'Inter', sans-serif",
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                style={{ background: 'none', border: 'none', color: '#8A8784', cursor: 'pointer', padding: '1px' }}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <UserMenu />
        </div>
      </header>

      {/* Main Home Container */}
      <main style={{ flex: '1 0 auto', padding: '24px 36px 28px', maxWidth: '1280px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
        {homeTab === 'whiteboards' ? (
          <SavedWhiteboardLibrary
            externalSearch={searchQuery}
            hideSearchBar
            itemsOverride={savedWhiteboards.items}
            isLoadingOverride={savedWhiteboards.isLoading}
            onLoadDetailOverride={savedWhiteboards.loadDetail}
            onRemoveOverride={savedWhiteboards.remove}
          />
        ) : (
        <>
        {/* 2. Compact Learning Hub Progress Banner */}
        <section style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '10px',
          border: '1px solid #E2E8F0',
          padding: '14px 20px',
          marginBottom: '24px',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
        }}>
          {/* Compact Title & Inline Progress Stats */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: 0, letterSpacing: '-0.3px' }}>
                My Learning Hub
              </h1>
              <span style={{
                fontSize: '10px',
                fontWeight: 700,
                color: '#191919',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                padding: '1px 6px',
                borderRadius: '8px',
                letterSpacing: '0.4px',
              }}>
                AI LABS
              </span>
            </div>

            {/* Slim Inline Stats Strip */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '12px', color: '#6B6966', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <BookOpen size={14} color="#000000" />
                <strong style={{ color: '#191919' }}>{totalItems}</strong> Courses
              </span>
              <span style={{ color: '#E3E1DE' }}>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <FileText size={14} color="#DC2626" />
                <strong style={{ color: '#191919' }}>{totalPdfs}</strong> PDFs Uploaded
              </span>
              <span style={{ color: '#E3E1DE' }}>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <CheckCircle2 size={14} color="#059669" />
                <strong style={{ color: '#191919' }}>{totalSolved} / {totalAssignments}</strong> Solved
                <span style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  color: overallMasteryPercent === 100 ? '#059669' : '#191919',
                  backgroundColor: overallMasteryPercent === 100 ? '#ECFDF5' : '#F7F6F5',
                  padding: '1px 5px',
                  borderRadius: '3px',
                }}>
                  {overallMasteryPercent}%
                </span>
              </span>
            </div>
          </div>
        </section>

        {/* 3. Coursera Course Catalog Cards Grid */}
        <section>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
            <div>
              <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#191919', margin: 0 }}>
                Enrolled Courses & Specializations
              </h2>
              <div style={{ fontSize: '13px', color: '#6B6966', marginTop: '2px' }}>
                Select a course to open its dedicated learning workspace and programming assignments
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenCreateModal}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#191919',
                border: '1px solid #E3E1DE',
                borderRadius: '6px',
                padding: '7px 14px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F7F6F5')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#FFFFFF')}
            >
              <Plus size={14} />
              <span>Enroll in New Course</span>
            </button>
          </div>

          {/* Cards Grid */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))',
            gap: '24px',
          }}>
            {courses.map((course) => {
              const bannerGrad = getPlatformBannerGradient(course.platform);
              const CoursePlatformIcon = getPlatformLogoComponent(course.platform);
              const docCount = course.documentCount ?? 0;
              const problemCount = course.problemCount ?? 0;
              const courseSolvedCount = Math.min(course.solvedCount ?? 0, problemCount);
              const progressPercent = problemCount > 0 ? Math.round((courseSolvedCount / problemCount) * 100) : 0;

              return (
                <div key={course.id} className="bsl-course-card">
                  {/* Card Top Banner with Platform Branding */}
                  <div style={{
                    height: '90px',
                    background: bannerGrad,
                    padding: '14px 18px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    color: '#FFFFFF',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        backgroundColor: 'rgba(255, 255, 255, 0.22)',
                        padding: '3px 8px',
                        borderRadius: '12px',
                        backdropFilter: 'blur(4px)',
                        letterSpacing: '0.3px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}>
                        {CoursePlatformIcon && (
                          <span style={{
                            backgroundColor: '#FFFFFF',
                            borderRadius: '3px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '2px',
                            lineHeight: 0,
                          }}>
                            <CoursePlatformIcon size={11} />
                          </span>
                        )}
                        <span>{course.platform}</span>
                      </span>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {[
                          { key: 'edit', title: 'Edit Course Name & Platform', label: `Edit ${course.title}`, icon: <Pencil size={13} />, onClick: (e: React.MouseEvent) => handleEditCourse(course, e) },
                          { key: 'delete', title: 'Delete Course', label: `Delete ${course.title}`, icon: <Trash2 size={13} />, onClick: (e: React.MouseEvent) => handleDeleteCourse(course, e) },
                        ].map((action) => (
                          <button
                            key={action.key}
                            type="button"
                            className="course-banner-icon-btn"
                            onClick={action.onClick}
                            title={action.title}
                            aria-label={action.label}
                          >
                            {action.icon}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <GraduationCap size={18} color="#FFFFFF" />
                      <span style={{ fontSize: '11px', fontWeight: 600, opacity: 0.9 }}>
                        Specialization Module
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div style={{ padding: '20px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <h3 style={{
                      fontSize: '16px',
                      fontWeight: 700,
                      color: '#0F172A',
                      margin: '0 0 10px 0',
                      lineHeight: '1.4',
                    }}>
                      {course.title}
                    </h3>

                    {course.description && (
                      <p style={{
                        fontSize: '12px',
                        color: '#64748B',
                        margin: '0 0 16px 0',
                        lineHeight: '1.5',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}>
                        {course.description}
                      </p>
                    )}

                    {/* Stats Row: PDFs Uploaded + Assignments */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '10px 12px',
                      backgroundColor: '#F8FAFC',
                      borderRadius: '6px',
                      border: '1px solid #E2E8F0',
                      marginBottom: '16px',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flex: 1 }}>
                        <FileText size={15} color="#DC2626" />
                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#191919' }}>
                          {docCount} {docCount === 1 ? 'PDF Uploaded' : 'PDFs Uploaded'}
                        </span>
                      </div>
                      <div style={{ width: '1px', height: '18px', backgroundColor: '#E3E1DE' }} />
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flex: 1 }}>
                        <Code2 size={15} color="#000000" />
                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#191919' }}>
                          {problemCount} {problemCount === 1 ? 'Assignment' : 'Assignments'}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div style={{ marginBottom: '20px', marginTop: 'auto' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontWeight: 600, color: '#6B6966', marginBottom: '5px' }}>
                        <span>Progress ({courseSolvedCount}/{problemCount})</span>
                        <span style={{ color: progressPercent === 100 ? '#059669' : '#191919' }}>{progressPercent}%</span>
                      </div>
                      <div style={{ height: '6px', backgroundColor: '#E3E1DE', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{
                          height: '100%',
                          width: `${progressPercent}%`,
                          backgroundColor: progressPercent === 100 ? '#10B981' : '#000000',
                          borderRadius: '3px',
                          transition: 'width 0.3s ease',
                        }} />
                      </div>
                    </div>

                    {/* Card Actions (Coursera Buttons) */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => onSelectCourse(course.id)}
                        style={{
                          flex: 1,
                          backgroundColor: '#000000',
                          color: '#FFFFFF',
                          border: 'none',
                          borderRadius: '5px',
                          padding: '9px 14px',
                          fontSize: '13px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          boxShadow: 'none',
                          transition: 'background-color 0.15s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#262626')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#000000')}
                      >
                        <span>Resume Course</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* "+ Enroll in New Course" Card */}
            <div onClick={handleOpenCreateModal} className="bsl-course-add-card">
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '12px',
              }}>
                <Plus size={24} color="#000000" />
              </div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', marginBottom: '4px' }}>
                Add New Course Module
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', maxWidth: '240px' }}>
                Create a course title to start uploading PDF notes and generating assignments
              </div>
            </div>
          </div>

          {!isLoading && activeQuery && courses.length === 0 && (
            <div style={{
              marginTop: '20px',
              padding: '20px',
              borderRadius: '8px',
              border: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}>
              <span style={{ fontSize: '13px', color: '#6B6966' }}>
                No courses matched <strong style={{ color: '#191919' }}>"{activeQuery}"</strong>.
              </span>
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                style={{
                  backgroundColor: '#F7F6F5',
                  border: '1px solid #E3E1DE',
                  borderRadius: '5px',
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#191919',
                  cursor: 'pointer',
                }}
              >
                Clear search
              </button>
            </div>
          )}
        </section>
        </>
        )}
      </main>

      {homeTab === 'courses' && (isLoading || totalItems > 0) && (() => {
        const safeTotalPages = Math.max(1, totalPages);
        const startItem = courses.length === 0 ? 0 : page * PAGE_SIZE + 1;
        const endItem = page * PAGE_SIZE + courses.length;
        const canGoPrev = !isLoading && page > 0;
        const canGoNext = !isLoading && page + 1 < safeTotalPages;

        return (
          <footer style={{
            position: 'sticky',
            bottom: 0,
            zIndex: 30,
            flexShrink: 0,
            backgroundColor: 'rgba(255, 255, 255, 0.96)',
            backdropFilter: 'blur(8px)',
            borderTop: '1px solid #E3E1DE',
            boxShadow: '0 -2px 10px rgba(0, 0, 0, 0.04)',
          }}>
            <div style={{
              maxWidth: '1280px',
              margin: '0 auto',
              width: '100%',
              boxSizing: 'border-box',
              padding: '12px 36px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
            }}>
              <div style={{ fontSize: '12px', color: '#6B6966', fontWeight: 500 }}>
                {isLoading
                  ? 'Loading courses...'
                  : `Showing ${startItem}–${endItem} of ${totalItems} ${totalItems === 1 ? 'course' : 'courses'}`}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={!canGoPrev}
                  onClick={() => goToPage(page - 1)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px',
                    backgroundColor: '#FFFFFF',
                    color: '#191919',
                    border: '1px solid #D5D2CD',
                    borderRadius: '6px',
                    padding: '6px 10px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: canGoPrev ? 'pointer' : 'not-allowed',
                    opacity: canGoPrev ? 1 : 0.45,
                  }}
                >
                  <ChevronLeft size={15} />
                  <span>Prev</span>
                </button>

                <span style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#191919',
                  padding: '0 6px',
                  minWidth: '82px',
                  textAlign: 'center',
                }}>
                  Page {page + 1} of {safeTotalPages}
                </span>

                <button
                  type="button"
                  aria-label="Next page"
                  disabled={!canGoNext}
                  onClick={() => goToPage(page + 1)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px',
                    backgroundColor: '#FFFFFF',
                    color: '#191919',
                    border: '1px solid #D5D2CD',
                    borderRadius: '6px',
                    padding: '6px 10px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: canGoNext ? 'pointer' : 'not-allowed',
                    opacity: canGoNext ? 1 : 0.45,
                  }}
                >
                  <span>Next</span>
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </footer>
        );
      })()}
      </div>

      {/* Course Creation & Editing Modal */}
      <CourseFormModal
        isOpen={courseModalState.isOpen}
        onClose={handleCloseCourseModal}
        initialCourse={courseModalState.course}
        onSubmit={handleSubmitCourseModal}
      />

      {/* Delete Course Confirmation Modal */}
      <DeleteCourseModal
        isOpen={Boolean(courseToDelete)}
        onClose={() => setCourseToDelete(null)}
        onConfirm={confirmDeleteCourse}
        courseTitle={courseToDelete?.title}
      />
    </div>
  );
};

export default CourseraHomePage;
