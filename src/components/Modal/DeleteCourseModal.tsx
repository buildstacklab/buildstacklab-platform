import React from 'react';
import { Trash2 } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';

interface DeleteCourseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  courseTitle?: string;
}

export const DeleteCourseModal: React.FC<DeleteCourseModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  courseTitle = 'this course',
}) => (
  <ConfirmDialog
    isOpen={isOpen}
    onClose={onClose}
    onConfirm={onConfirm}
    title="Delete Course"
    subtitle="Permanent course & document removal"
    icon={<Trash2 size={20} />}
    message={
      <>
        Are you sure you want to delete <strong style={{ color: '#0F172A' }}>"{courseTitle}"</strong> and all its uploaded PDF notes?
      </>
    }
    warningText="This action cannot be undone. All syllabus modules and generated assignments for this course will be permanently removed."
    confirmLabel="Delete Course"
    confirmingLabel="Deleting..."
    confirmIcon={<Trash2 size={14} />}
    maxWidth={440}
  />
);

export default DeleteCourseModal;
