import React from 'react';
import { Trash2, FileText } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';

interface DeleteDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  documentTitle?: string;
  trackName?: string;
}

export const DeleteDocumentModal: React.FC<DeleteDocumentModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  documentTitle = 'this document',
  trackName,
}) => (
  <ConfirmDialog
    isOpen={isOpen}
    onClose={onClose}
    onConfirm={onConfirm}
    title="Delete PDF Document"
    subtitle={`${trackName ? `${trackName} • ` : ''}Permanent document & lab removal`}
    icon={<Trash2 size={20} />}
    message="Are you sure you want to delete this PDF literature note?"
    highlightBox={
      <div className="bsl-info-box">
        <div
          style={{
            width: 32, height: 32, borderRadius: 6, background: '#EFF6FF',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563EB', flexShrink: 0,
          }}
        >
          <FileText size={16} />
        </div>
        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <div
            style={{ fontSize: 13, fontWeight: 600, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            title={documentTitle}
          >
            {documentTitle}
          </div>
          <div style={{ fontSize: 11, color: '#64748B', marginTop: 1 }}>
            PDF Document & Generated Challenges
          </div>
        </div>
      </div>
    }
    warningText="This action cannot be undone. All autograded coding challenges, starter templates, and test harnesses generated from this document will be permanently deleted."
    confirmLabel="Delete PDF"
    confirmingLabel="Deleting..."
    confirmIcon={<Trash2 size={14} />}
    maxWidth={460}
  />
);

export default DeleteDocumentModal;
