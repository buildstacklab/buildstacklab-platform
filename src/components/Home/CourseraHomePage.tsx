import React, { useState, useEffect, useMemo } from 'react';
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
} from 'lucide-react';
import api, { CourseDto, CourseDocumentDto, UserStatsDto } from '../../services/api';
import PdfReaderModal from '../PdfReader/PdfReaderModal';
import DeleteCourseModal from '../Modal/DeleteCourseModal';
import CourseFormModal from '../Modal/CourseFormModal';
import UserMenu from '../Common/UserMenu';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import { getPlatformLogoComponent, getPlatformBannerGradient } from '../../utils/platformPartners';

interface CourseraHomePageProps {
  onSelectCourse: (courseId: string) => void;
  userStats?: UserStatsDto | null;
  onRefreshStats?: () => void;
  onCoursesChanged?: () => void;
}

export const CourseraHomePage: React.FC<CourseraHomePageProps> = ({
  onSelectCourse,
  userStats,
  onRefreshStats,
  onCoursesChanged,
}) => {
  const [courseToDelete, setCourseToDelete] = useState<CourseDto | null>(null);

  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [courseDocumentsMap, setCourseDocumentsMap] = useState<Record<string, CourseDocumentDto[]>>({});
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Course Creation / Editing Modal State
  const [courseModalState, setCourseModalState] = useState<{
    isOpen: boolean;
    course: CourseDto | null;
  }>({ isOpen: false, course: null });

  // PDF reading modal
  const [readingDoc, setReadingDoc] = useState<{
    doc: CourseDocumentDto;
    courseTitle: string;
    coursePlatform: string;
  } | null>(null);

  const loadCoursesData = async () => {
    try {
      const list = await api.getCourses();
      setCourses(list);

      const docMap: Record<string, CourseDocumentDto[]> = {};
      await Promise.all(
        list.map(async (c) => {
          try {
            docMap[c.id] = await api.getCourseDocuments(c.id);
          } catch {
            docMap[c.id] = [];
          }
        })
      );
      setCourseDocumentsMap(docMap);
    } catch (err) {
      console.warn('Failed to load courses on home page:', err);
    }
  };

  useEffect(() => {
    let active = true;
    api
      .getCourses()
      .then(async (list) => {
        if (!active) return;
        setCourses(list);
        const docMap: Record<string, CourseDocumentDto[]> = {};
        await Promise.all(
          list.map(async (c) => {
            try {
              docMap[c.id] = await api.getCourseDocuments(c.id);
            } catch {
              docMap[c.id] = [];
            }
          })
        );
        if (active) setCourseDocumentsMap(docMap);
      })
      .catch((err) => console.warn('Failed to load courses on home page:', err));
    return () => {
      active = false;
    };
  }, []);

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
      setCourses((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
      onCoursesChanged?.();
      return;
    }

    const created = await api.createCourse(data);
    onCoursesChanged?.();
    await loadCoursesData();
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
      await loadCoursesData();
      onCoursesChanged?.();
      onRefreshStats?.();
    } catch (err) {
      console.error('Failed to delete course:', err);
    }
  };

  // Filter courses by search
  const filteredCourses = useMemo(() => {
    if (!searchQuery.trim()) return courses;
    const q = searchQuery.toLowerCase();
    return courses.filter((c) => {
      const matchTitle = c.title.toLowerCase().includes(q);
      const matchPlatform = c.platform.toLowerCase().includes(q);
      const docs = courseDocumentsMap[c.id] || [];
      const matchDoc = docs.some((d) => d.title.toLowerCase().includes(q));
      return matchTitle || matchPlatform || matchDoc;
    });
  }, [courses, searchQuery, courseDocumentsMap]);

  // Aggregate stats
  const totalPdfs = useMemo(() => {
    let count = 0;
    Object.values(courseDocumentsMap).forEach((docs) => (count += docs.length));
    return count;
  }, [courseDocumentsMap]);

  const totalAssignments = useMemo(() => {
    let count = 0;
    Object.values(courseDocumentsMap).forEach((docs) => {
      docs.forEach((d) => {
        count += (d.problems?.length || d.problemIds?.length || 0);
      });
    });
    return count;
  }, [courseDocumentsMap]);

  const solvedProblemSet = useMemo(
    () => new Set(userStats?.solvedProblemIds || []),
    [userStats?.solvedProblemIds]
  );

  // Solved assignments strictly belonging to the enrolled courses (fixes 5 / 2 math bug)
  const enrolledSolvedCount = useMemo(() => {
    if (solvedProblemSet.size === 0) return 0;
    let count = 0;
    Object.values(courseDocumentsMap).forEach((docs) => {
      docs.forEach((d) => {
        (d.problems || []).forEach((p) => {
          if (solvedProblemSet.has(p.id)) {
            count++;
          }
        });
      });
    });
    return Math.min(count, totalAssignments);
  }, [courseDocumentsMap, solvedProblemSet, totalAssignments]);

  const overallMasteryPercent = useMemo(() => {
    if (totalAssignments === 0) return 0;
    return Math.round((enrolledSolvedCount / totalAssignments) * 100);
  }, [enrolledSolvedCount, totalAssignments]);

  return (
    <div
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
        display: 'flex',
        flexDirection: 'column',
        WebkitOverflowScrolling: 'touch',
      }}
    >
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
              style={{
                background: 'none',
                border: 'none',
                borderBottom: '2px solid #000000',
                color: '#000000',
                padding: '18px 12px 16px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              My Learning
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
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search courses or topics..."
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
                onClick={() => setSearchQuery('')}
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
      <main style={{ flex: '1 0 auto', padding: '24px 36px 48px', maxWidth: '1280px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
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
                <strong style={{ color: '#191919' }}>{courses.length}</strong> Courses
              </span>
              <span style={{ color: '#E3E1DE' }}>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <FileText size={14} color="#DC2626" />
                <strong style={{ color: '#191919' }}>{totalPdfs}</strong> PDFs Uploaded
              </span>
              <span style={{ color: '#E3E1DE' }}>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <CheckCircle2 size={14} color="#059669" />
                <strong style={{ color: '#191919' }}>{enrolledSolvedCount} / {totalAssignments}</strong> Solved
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
            {filteredCourses.map((course) => {
              const docs = courseDocumentsMap[course.id] || [];
              const bannerGrad = getPlatformBannerGradient(course.platform);
              const CoursePlatformIcon = getPlatformLogoComponent(course.platform);
              const problemCount = docs.reduce((sum, d) => sum + (d.problems?.length || d.problemIds?.length || 0), 0);

              // Calculate solved count for this course in O(1) per problem
              let courseSolvedCount = 0;
              if (solvedProblemSet.size > 0) {
                docs.forEach((d) => {
                  (d.problems || []).forEach((p) => {
                    if (solvedProblemSet.has(p.id)) {
                      courseSolvedCount++;
                    }
                  });
                });
              }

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
                          {docs.length} {docs.length === 1 ? 'PDF Uploaded' : 'PDFs Uploaded'}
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
        </section>
      </main>

      {/* Course Creation & Editing Modal */}
      <CourseFormModal
        isOpen={courseModalState.isOpen}
        onClose={handleCloseCourseModal}
        initialCourse={courseModalState.course}
        onSubmit={handleSubmitCourseModal}
      />

      {/* PDF Reader Modal */}
      <PdfReaderModal
        isOpen={Boolean(readingDoc)}
        onClose={() => setReadingDoc(null)}
        document={readingDoc?.doc || null}
        courseTitle={readingDoc?.courseTitle}
        coursePlatform={readingDoc?.coursePlatform}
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
