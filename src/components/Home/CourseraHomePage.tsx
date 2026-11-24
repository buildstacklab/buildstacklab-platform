import React, { useState, useEffect, useMemo } from 'react';
import {
  GraduationCap,
  BookOpen,
  FileText,
  CheckCircle2,
  Sparkles,
  Plus,
  Search,
  ArrowRight,
  Trash2,
  Eye,
  Download,
  Layers,
  Code2,
  Award,
  Clock,
  ChevronRight,
  X,
  LogOut,
} from 'lucide-react';
import api, { CourseDto, CourseDocumentDto, ProblemDto, UserStatsDto } from '../../services/api';
import PdfReaderModal from '../PdfReader/PdfReaderModal';
import DeleteCourseModal from '../Modal/DeleteCourseModal';
import { useAuth } from '../../context/AuthContext';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import { getPlatformLogoComponent } from '../Brand/UniversityPartnerLogos';

interface CourseraHomePageProps {
  onSelectCourse: (courseId: string) => void;
  userStats?: UserStatsDto | null;
  onRefreshStats?: () => void;
}

export const CourseraHomePage: React.FC<CourseraHomePageProps> = ({
  onSelectCourse,
  userStats,
  onRefreshStats,
}) => {
  const { user, isAuthenticated, logout, openAuthModal } = useAuth();
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [courseToDelete, setCourseToDelete] = useState<CourseDto | null>(null);

  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [courseDocumentsMap, setCourseDocumentsMap] = useState<Record<string, CourseDocumentDto[]>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Course Enrollment State
  const [newCourseTitle, setNewCourseTitle] = useState<string>('');
  const [newCoursePlatform, setNewCoursePlatform] = useState<string>('BuildStackLab');
  const [customPlatform, setCustomPlatform] = useState<string>('');
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);

  // PDF reading modal
  const [readingDoc, setReadingDoc] = useState<{
    doc: CourseDocumentDto;
    courseTitle: string;
    coursePlatform: string;
  } | null>(null);

  // Fetch all courses and their documents
  const loadCoursesData = async () => {
    setIsLoading(true);
    try {
      const list = await api.getCourses();
      setCourses(list);

      // Fetch documents for each course
      const docMap: Record<string, CourseDocumentDto[]> = {};
      await Promise.all(
        list.map(async (c) => {
          try {
            const docs = await api.getCourseDocuments(c.id);
            docMap[c.id] = docs;
          } catch (e) {
            docMap[c.id] = [];
          }
        })
      );
      setCourseDocumentsMap(docMap);
    } catch (err) {
      console.warn('Failed to load courses on home page:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCoursesData();
  }, []);

  // Create course independently
  const handleCreateCourseOnly = async (e: React.FormEvent) => {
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
      setShowCreateModal(false);
      await loadCoursesData();
      onSelectCourse(created.id);
    } catch (err) {
      console.error('Failed to create course:', err);
    }
  };

  const handleOpenCreateModal = () => {
    setNewCourseTitle('');
    setNewCoursePlatform('BuildStackLab');
    setCustomPlatform('');
    setShowCreateModal(true);
  };

  const handleCloseCreateModal = () => {
    setShowCreateModal(false);
    setNewCourseTitle('');
    setNewCoursePlatform('BuildStackLab');
    setCustomPlatform('');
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

  // Solved assignments strictly belonging to the enrolled courses (fixes 5 / 2 math bug)
  const enrolledSolvedCount = useMemo(() => {
    if (!userStats?.solvedProblemIds || userStats.solvedProblemIds.length === 0) return 0;
    const solvedSet = new Set(userStats.solvedProblemIds);
    let count = 0;
    Object.values(courseDocumentsMap).forEach((docs) => {
      docs.forEach((d) => {
        (d.problems || []).forEach((p) => {
          if (solvedSet.has(p.id)) {
            count++;
          }
        });
      });
    });
    return Math.min(count, totalAssignments);
  }, [courseDocumentsMap, userStats, totalAssignments]);

  const overallMasteryPercent = useMemo(() => {
    if (totalAssignments === 0) return 0;
    return Math.round((enrolledSolvedCount / totalAssignments) * 100);
  }, [enrolledSolvedCount, totalAssignments]);

  // Platform style helpers
  const getPlatformColors = (platform: string) => {
    const p = (platform || '').toLowerCase();
    if (p.includes('deeplearning')) {
      return { color: '#6366F1', bg: '#EEF2FF', border: '#C7D2FE', bannerGrad: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)' };
    }
    if (p.includes('mit')) {
      return { color: '#DC2626', bg: '#FEF2F2', border: '#FECACA', bannerGrad: 'linear-gradient(135deg, #A31F34 0%, #7A1224 100%)' };
    }
    if (p.includes('stanford')) {
      return { color: '#8C1515', bg: '#FEF2F2', border: '#FECACA', bannerGrad: 'linear-gradient(135deg, #8C1515 0%, #5E0D0D 100%)' };
    }
    if (p.includes('harvard')) {
      return { color: '#A51C30', bg: '#FEF2F2', border: '#FECACA', bannerGrad: 'linear-gradient(135deg, #A51C30 0%, #6E0F1E 100%)' };
    }
    if (p.includes('cmu') || p.includes('carnegie')) {
      return { color: '#C41230', bg: '#FEF2F2', border: '#FECACA', bannerGrad: 'linear-gradient(135deg, #C41230 0%, #8A0A20 100%)' };
    }
    if (p.includes('coursera')) {
      return { color: '#0056D2', bg: '#EFF6FF', border: '#BFDBFE', bannerGrad: 'linear-gradient(135deg, #0056D2 0%, #003E99 100%)' };
    }
    if (p.includes('custom') || p.includes('pdf')) {
      return { color: '#DC2626', bg: '#FEF2F2', border: '#FECACA', bannerGrad: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)' };
    }
    return { color: '#000000', bg: '#F7F6F5', border: '#E3E1DE', bannerGrad: 'linear-gradient(135deg, #191919 0%, #000000 100%)' };
  };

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

          {/* User Auth & Profile Controls */}
          {isAuthenticated && user ? (
            <div style={{ position: 'relative' }}>
              <div
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                title={`${user.fullName} (${user.email})`}
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                {user.fullName ? user.fullName.charAt(0).toUpperCase() : user.email.charAt(0).toUpperCase()}
              </div>

              {isProfileMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: '40px',
                    right: 0,
                    width: '220px',
                    backgroundColor: '#FFFFFF',
                    borderRadius: '8px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.04)',
                    border: '1px solid #E3E1DE',
                    padding: '12px',
                    zIndex: 100,
                  }}
                >
                  <div style={{ marginBottom: '8px' }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#000000' }}>{user.fullName}</div>
                    <div style={{ fontSize: '11px', color: '#6B6966', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</div>
                    <div style={{ marginTop: '4px' }}>
                      <span style={{ fontSize: '10px', fontWeight: 600, color: '#191919', backgroundColor: '#EAE7E3', padding: '1px 6px', borderRadius: '4px' }}>
                        {user.role}
                      </span>
                    </div>
                  </div>
                  <div style={{ height: '1px', backgroundColor: '#E3E1DE', margin: '8px 0' }} />
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      logout();
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 8px',
                      borderRadius: '4px',
                      border: 'none',
                      background: 'none',
                      color: '#DC2626',
                      fontSize: '12px',
                      fontWeight: 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#FEF2F2')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <LogOut size={13} />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#191919',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: '6px 12px',
                }}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('signup')}
                style={{
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  border: '1px solid #000000',
                  borderRadius: '6px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#262626')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#000000')}
              >
                Join for Free
              </button>
            </div>
          )}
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
              const platformStyle = getPlatformColors(course.platform);
              const CoursePlatformIcon = getPlatformLogoComponent(course.platform);
              const problemCount = docs.reduce((sum, d) => sum + (d.problems?.length || d.problemIds?.length || 0), 0);

              // Calculate solved count for this course
              let courseSolvedCount = 0;
              if (userStats?.solvedProblemIds) {
                docs.forEach((d) => {
                  (d.problems || []).forEach((p) => {
                    if (userStats.solvedProblemIds.includes(p.id)) {
                      courseSolvedCount++;
                    }
                  });
                });
              }

              const progressPercent = problemCount > 0 ? Math.round((courseSolvedCount / problemCount) * 100) : 0;

              return (
                <div
                  key={course.id}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 2px 5px rgba(0,0,0,0.04)',
                    transition: 'all 0.2s ease',
                    position: 'relative',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.boxShadow = '0 8px 18px rgba(0, 0, 0, 0.06)';
                    e.currentTarget.style.borderColor = '#000000';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'none';
                    e.currentTarget.style.boxShadow = '0 2px 5px rgba(0,0,0,0.04)';
                    e.currentTarget.style.borderColor = '#E3E1DE';
                  }}
                >
                  {/* Card Top Banner with Platform Branding */}
                  <div style={{
                    height: '90px',
                    background: platformStyle.bannerGrad,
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

                      <button
                        type="button"
                        onClick={(e) => handleDeleteCourse(course, e)}
                        title="Delete Course"
                        style={{
                          background: 'rgba(0, 0, 0, 0.2)',
                          border: 'none',
                          color: '#FFFFFF',
                          borderRadius: '4px',
                          padding: '4px',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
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
            <div
              onClick={handleOpenCreateModal}
              style={{
                backgroundColor: '#FFFFFF',
                border: '2px dashed #E3E1DE',
                borderRadius: '10px',
                minHeight: '280px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '30px',
                cursor: 'pointer',
                textAlign: 'center',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = '#000000';
                e.currentTarget.style.backgroundColor = '#F7F6F5';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = '#E3E1DE';
                e.currentTarget.style.backgroundColor = '#FFFFFF';
              }}
            >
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

      {/* Course Creation Modal */}
      {showCreateModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={handleCloseCreateModal}
        >
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '8px',
              border: '1px solid #E2E8F0',
              padding: '24px 28px',
              width: '440px',
              boxShadow: '0 20px 40px rgba(0, 86, 210, 0.15)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <GraduationCap size={20} color="#000000" />
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#191919' }}>
                  Enroll in New Course
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseCreateModal}
                style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateCourseOnly}>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#191919', marginBottom: '6px' }}>
                  Course Title:
                </label>
                <input
                  type="text"
                  value={newCourseTitle}
                  onChange={(e) => setNewCourseTitle(e.target.value)}
                  placeholder="e.g. Distributed Systems & Consensus"
                  autoFocus
                  style={{
                    width: '100%',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '5px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: '#0F172A',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#191919', marginBottom: '6px' }}>
                  Platform / University:
                </label>
                <select
                  value={newCoursePlatform}
                  onChange={(e) => {
                    setNewCoursePlatform(e.target.value);
                    if (e.target.value !== 'Other') {
                      setCustomPlatform('');
                    }
                  }}
                  style={{
                    width: '100%',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '5px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: '#0F172A',
                    boxSizing: 'border-box',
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
                  <option value="Self-Study">Self-Study</option>
                  <option value="Other">Other</option>
                </select>

                {newCoursePlatform === 'Other' && (
                  <div style={{ marginTop: '10px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#6B6966', marginBottom: '4px' }}>
                      Platform / University Name:
                    </label>
                    <input
                      type="text"
                      value={customPlatform}
                      onChange={(e) => setCustomPlatform(e.target.value)}
                      placeholder="e.g. Stanford University, Harvard, edX"
                      autoFocus
                      required
                      style={{
                        width: '100%',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #CBD5E1',
                        borderRadius: '5px',
                        padding: '8px 10px',
                        fontSize: '13px',
                        color: '#0F172A',
                        boxSizing: 'border-box',
                        outline: 'none',
                      }}
                    />
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleCloseCreateModal}
                  style={{
                    backgroundColor: '#F7F6F5',
                    color: '#6B6966',
                    border: '1px solid #E3E1DE',
                    borderRadius: '4px',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    backgroundColor: '#000000',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '4px',
                    padding: '7px 16px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: 'none',
                  }}
                >
                  Create Course
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
