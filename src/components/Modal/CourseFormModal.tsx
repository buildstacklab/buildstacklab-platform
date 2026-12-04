import React, { useState } from 'react';
import { GraduationCap, Pencil, X, Loader2 } from 'lucide-react';
import { CourseDto } from '../../services/api';
import { getPlatformLogoComponent } from '../../utils/platformPartners';
import ModalShell from './ModalShell';

const COURSE_PLATFORM_OPTIONS = [
  'BuildStackLab',
  'MIT OpenCourseWare',
  'Stanford Online',
  'Coursera',
  'DeepLearning.AI',
  'Harvard University',
  'CMU Database Group',
  'Custom PDF Uploads',
  'Udemy',
  'Self-Study',
] as const;

const PRESET_PLATFORM_MAP = new Map<string, string>(
  COURSE_PLATFORM_OPTIONS.map((opt) => [opt.toLowerCase(), opt])
);

function resolvePlatformSelection(platform?: string) {
  const trimmed = (platform || '').trim();
  if (!trimmed) return { selectedPlatform: 'BuildStackLab', customPlatform: '' };
  const matched = PRESET_PLATFORM_MAP.get(trimmed.toLowerCase());
  return matched
    ? { selectedPlatform: matched, customPlatform: '' }
    : { selectedPlatform: 'Other', customPlatform: trimmed };
}

interface CourseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCourse?: CourseDto | null;
  onSubmit: (data: { title: string; platform: string }) => Promise<void> | void;
}

const CourseFormDialog: React.FC<Omit<CourseFormModalProps, 'isOpen'>> = ({
  onClose,
  initialCourse,
  onSubmit,
}) => {
  const isEditMode = Boolean(initialCourse);
  const [title, setTitle] = useState(() => initialCourse?.title || '');
  const [platformState, setPlatformState] = useState(() => resolvePlatformSelection(initialCourse?.platform));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { selectedPlatform: platform, customPlatform } = platformState;
  const previewPlatform = platform === 'Other' ? customPlatform.trim() : platform;
  const previewLogo = getPlatformLogoComponent(previewPlatform)?.({ size: 13 }) ?? null;
  const isSubmitDisabled = isSubmitting || !title.trim() || (platform === 'Other' && !customPlatform.trim());

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const resolvedPlatform = platform === 'Other' ? customPlatform.trim() : platform;
    if (!trimmedTitle) return setError('Course title cannot be empty.');
    if (!resolvedPlatform) return setError('Please enter a platform or university name.');

    setIsSubmitting(true);
    setError(null);
    try {
      await onSubmit({ title: trimmedTitle, platform: resolvedPlatform });
      onClose();
    } catch (err: any) {
      setError(err?.message || `Failed to ${isEditMode ? 'update' : 'create'} course.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell isOpen onClose={onClose} disabled={isSubmitting} maxWidth={440} titleId="course-form-modal-title">
      <div className="bsl-modal-header" style={{ padding: '20px 24px 14px' }}>
        <h3 id="course-form-modal-title" className="bsl-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isEditMode ? <Pencil size={18} /> : <GraduationCap size={20} />}
          <span>{isEditMode ? 'Edit Course' : 'Enroll in New Course'}</span>
        </h3>
        <button type="button" className="bsl-modal-close" onClick={onClose} disabled={isSubmitting} aria-label="Close">
          <X size={16} />
        </button>
      </div>

      <form onSubmit={handleFormSubmit} className="bsl-modal-body" style={{ padding: '18px 24px 22px' }}>
        <div style={{ marginBottom: 14 }}>
          <label htmlFor="course-form-title" className="bsl-label">Course Title:</label>
          <input
            id="course-form-title"
            type="text"
            className="bsl-input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Distributed Systems & Consensus"
            maxLength={255}
            autoFocus
            disabled={isSubmitting}
          />
        </div>

        <div style={{ marginBottom: 18 }}>
          <label htmlFor="course-form-platform" className="bsl-label">
            <span>Platform / University:</span>
            {previewLogo && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#6b6966', fontWeight: 500 }}>
                {previewLogo}
                <span>{previewPlatform}</span>
              </span>
            )}
          </label>
          <select
            id="course-form-platform"
            className="bsl-input"
            value={platform}
            onChange={(e) => {
              const next = e.target.value;
              setPlatformState((prev) => ({ selectedPlatform: next, customPlatform: next === 'Other' ? prev.customPlatform : '' }));
              if (error) setError(null);
            }}
            disabled={isSubmitting}
          >
            {COURSE_PLATFORM_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
            <option value="Other">Other</option>
          </select>

          {platform === 'Other' && (
            <div style={{ marginTop: 10 }}>
              <label htmlFor="course-form-custom-platform" className="bsl-label" style={{ fontSize: 11, color: '#6b6966', marginBottom: 4 }}>
                Platform / University Name:
              </label>
              <input
                id="course-form-custom-platform"
                type="text"
                className="bsl-input"
                value={customPlatform}
                onChange={(e) => {
                  const nextCustom = e.target.value;
                  setPlatformState((prev) => ({ ...prev, customPlatform: nextCustom }));
                  if (error) setError(null);
                }}
                placeholder="e.g. UC Berkeley, Stanford University, edX"
                maxLength={64}
                autoFocus
                required
                disabled={isSubmitting}
              />
            </div>
          )}
        </div>

        {error && <div role="alert" className="bsl-banner bsl-banner--danger" style={{ marginBottom: 14 }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="bsl-btn bsl-btn-secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="submit" className="bsl-btn bsl-btn-primary" disabled={isSubmitDisabled}>
            {isSubmitting && <Loader2 size={13} className="animate-spin" />}
            <span>{isSubmitting ? (isEditMode ? 'Saving...' : 'Creating...') : (isEditMode ? 'Save Changes' : 'Create Course')}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const CourseFormModal: React.FC<CourseFormModalProps> = ({ isOpen, onClose, initialCourse, onSubmit }) => {
  if (!isOpen) return null;
  const dialogKey = initialCourse ? `edit:${initialCourse.id}:${initialCourse.title}:${initialCourse.platform}` : 'create';
  return <CourseFormDialog key={dialogKey} onClose={onClose} initialCourse={initialCourse} onSubmit={onSubmit} />;
};

export default CourseFormModal;
