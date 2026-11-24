import React, { useState, useRef } from 'react';
import { Sparkles, X, UploadCloud, FileText, Loader2, CheckCircle2 } from 'lucide-react';
import { DifficultyMixSelector } from '../Common/DifficultyMixSelector';

interface ProblemConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'upload' | 'regenerate';
  courseTitle?: string;
  documentTitle?: string;
  initialFile?: File | null;
  onConfirm: (
    counts: { easyCount: number; mediumCount: number; hardCount: number },
    file?: File
  ) => Promise<void>;
}

export const ProblemConfigModal: React.FC<ProblemConfigModalProps> = ({
  isOpen,
  onClose,
  mode,
  courseTitle = 'Course',
  documentTitle,
  initialFile = null,
  onConfirm,
}) => {
  const [file, setFile] = useState<File | null>(initialFile);
  const [easyCount, setEasyCount] = useState<number>(1);
  const [mediumCount, setMediumCount] = useState<number>(1);
  const [hardCount, setHardCount] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync initialFile if updated
  React.useEffect(() => {
    if (initialFile) {
      setFile(initialFile);
    }
  }, [initialFile]);

  if (!isOpen) return null;

  const total = easyCount + mediumCount + hardCount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'upload' && !file) {
      alert('Please select a PDF document first.');
      return;
    }
    if (total <= 0) {
      alert('Please choose at least 1 problem to generate.');
      return;
    }

    try {
      setIsSubmitting(true);
      await onConfirm({ easyCount, mediumCount, hardCount }, file || undefined);
      onClose();
    } catch (err) {
      console.error('Failed to configure problem generation:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '16px',
        animation: 'fadeIn 0.15s ease-out',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '480px',
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
          border: '1px solid #E2E8F0',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#F8FAFC',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Sparkles size={16} color="#000000" />
            </div>
            <div>
              <h3
                style={{
                  fontSize: '15px',
                  fontWeight: 800,
                  color: '#0F172A',
                  margin: 0,
                }}
              >
                {mode === 'upload' ? 'Upload Notes & Generate Labs' : 'Regenerate Assignments'}
              </h3>
              <p style={{ fontSize: '11px', color: '#64748B', margin: '2px 0 0 0' }}>
                {courseTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            style={{
              background: 'none',
              border: 'none',
              color: '#94A3B8',
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              padding: '4px',
              borderRadius: '4px',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Target Document Info or File Picker */}
          {mode === 'regenerate' ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 14px',
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '8px',
              }}
            >
              <FileText size={20} color="#DC2626" />
              <div style={{ overflow: 'hidden' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                  Target Document
                </span>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {documentTitle || 'Course Document'}
                </div>
              </div>
            </div>
          ) : (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    if (!f.name.toLowerCase().endsWith('.pdf')) {
                      alert('Only PDF files are supported.');
                      return;
                    }
                    setFile(f);
                  }
                }}
              />
              {!file ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: '2px dashed #CBD5E1',
                    borderRadius: '8px',
                    padding: '18px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    backgroundColor: '#F8FAFC',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#F7F6F5';
                    e.currentTarget.style.borderColor = '#000000';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = '#F8FAFC';
                    e.currentTarget.style.borderColor = '#CBD5E1';
                  }}
                >
                  <UploadCloud size={24} color="#000000" style={{ marginBottom: '6px' }} />
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#191919' }}>
                    Click to select lecture notes PDF
                  </div>
                  <div style={{ fontSize: '11px', color: '#6B6966' }}>
                    Supports PDF files
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    backgroundColor: '#F7F6F5',
                    border: '1px solid #E3E1DE',
                    borderRadius: '8px',
                    overflow: 'hidden',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden', minWidth: 0, flex: 1, marginRight: '8px' }}>
                    <FileText size={18} color="#000000" style={{ flexShrink: 0 }} />
                    <span
                      title={file.name}
                      style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        color: '#191919',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      {file.name}
                    </span>
                    <span style={{ fontSize: '11px', color: '#64748B', flexShrink: 0 }}>
                      ({(file.size / 1024).toFixed(0)} KB)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#64748B',
                      cursor: 'pointer',
                      padding: '2px',
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Difficulty Mix Selector Component */}
          <DifficultyMixSelector
            easyCount={easyCount}
            setEasyCount={setEasyCount}
            mediumCount={mediumCount}
            setMediumCount={setMediumCount}
            hardCount={hardCount}
            setHardCount={setHardCount}
          />

          <div
            style={{
              fontSize: '11px',
              color: '#64748B',
              backgroundColor: '#F8FAFC',
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid #E2E8F0',
              lineHeight: 1.4,
            }}
          >
            💡 Our AI reads the document, extracts key algorithms and data structures, and synthesizes <strong>{total} complete programming {total === 1 ? 'assignment' : 'assignments'}</strong> with starter templates, test cases, and solutions.
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', paddingTop: '4px' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                backgroundColor: '#F1F5F9',
                border: '1px solid #CBD5E1',
                borderRadius: '6px',
                padding: '8px 14px',
                fontSize: '12px',
                fontWeight: 600,
                color: '#475569',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
              }}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting || (mode === 'upload' && !file)}
              style={{
                backgroundColor: '#000000',
                border: '1px solid #000000',
                borderRadius: '6px',
                padding: '8px 16px',
                fontSize: '12px',
                fontWeight: 700,
                color: '#FFFFFF',
                cursor: isSubmitting || (mode === 'upload' && !file) ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: 'none',
              }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Synthesizing Labs...</span>
                </>
              ) : (
                <>
                  <Sparkles size={14} />
                  <span>{mode === 'upload' ? `Generate ${total} Labs →` : `Regenerate ${total} Labs →`}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProblemConfigModal;
