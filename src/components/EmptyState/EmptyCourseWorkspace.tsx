import React, { useRef, useState } from 'react';
import { UploadCloud, FileText, ArrowLeft, Sparkles, Code2, Loader2 } from 'lucide-react';
import { DifficultyMixSelector } from '../Common/DifficultyMixSelector';
import { ProblemGenerationOptions } from '../../services/api';

interface EmptyCourseWorkspaceProps {
  courseTitle?: string;
  coursePlatform?: string;
  onUploadPdf?: (file: File, options?: ProblemGenerationOptions) => Promise<void> | void;
  isUploading?: boolean;
  uploadStatusText?: string;
  onBackToHome?: () => void;
}

export const EmptyCourseWorkspace: React.FC<EmptyCourseWorkspaceProps> = ({
  courseTitle = 'This Course',
  coursePlatform = 'BuildStackLab',
  onUploadPdf,
  isUploading = false,
  uploadStatusText = '',
  onBackToHome,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [localUploading, setLocalUploading] = useState(false);
  const [localStatus, setLocalStatus] = useState('');
  const maxLength = 30;

  // Difficulty mix configuration
  const [easyCount, setEasyCount] = useState<number>(1);
  const [mediumCount, setMediumCount] = useState<number>(1);
  const [hardCount, setHardCount] = useState<number>(0);

  const activeUploading = isUploading || localUploading;
  const activeStatusText = uploadStatusText || localStatus;

  const handleChooseFile = () => {
    if (activeUploading) return;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const processFile = async (file: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      alert('Please upload a PDF file (.pdf).');
      return;
    }
    const truncatedFileName = file.name.length > maxLength ? `${file.name.slice(0, maxLength)}...` : file.name;
    const totalSelected = easyCount + mediumCount + hardCount;
    if (onUploadPdf) {
      try {
        setLocalUploading(true);
        setLocalStatus(`Uploading "${truncatedFileName}" & extracting ${totalSelected} AI assignments...`);
        await onUploadPdf(file, { easyCount, mediumCount, hardCount });
      } catch (err) {
        console.error('Failed to upload PDF:', err);
      } finally {
        setLocalUploading(false);
        setLocalStatus('');
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  return (
    <div
      style={{
        flex: 1,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 24px',
        backgroundColor: '#F8FAFC',
        overflowY: 'auto',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <div
        style={{
          width: '100%',
          maxWidth: '680px',
          backgroundColor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '16px',
          padding: '40px 36px',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative',
        }}
      >
        {/* Course Platform & Badge Header */}
        <div
          style={{
            width: '80px',
            height: '80px',
            borderRadius: '24px',
            backgroundColor: activeUploading ? '#F7F6F5' : '#FFFFFF',
            border: activeUploading ? '2px solid #000000' : '2px dashed #E3E1DE',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '20px',
            transition: 'all 0.2s ease',
          }}
        >
          {activeUploading ? (
            <Loader2 size={36} color="#000000" style={{ animation: 'spin 1s linear infinite' }} />
          ) : (
            <UploadCloud size={38} color="#000000" />
          )}
        </div>

        {/* Title & Subtitle */}
        <h2
          style={{
            fontSize: '22px',
            fontWeight: 800,
            color: '#191919',
            margin: '0 0 10px 0',
            letterSpacing: '-0.3px',
          }}
        >
          {activeUploading ? 'Processing Course Material' : 'No PDF Notes or Syllabus Uploaded Yet'}
        </h2>

        <p
          style={{
            fontSize: '14px',
            color: '#6B6966',
            lineHeight: '1.6',
            maxWidth: '520px',
            margin: '0 0 28px 0',
          }}
        >
          {activeUploading
            ? activeStatusText || 'Our AI agent is reading your course lecture notes and synthesizing customized coding assignments...'
            : `This course currently has no assignments because no lecture notes have been uploaded. Upload a PDF of your lecture slides, syllabus, or problem sheet to automatically generate hands-on programming challenges.`}
        </p>

        {/* Difficulty Mix Configuration */}
        {!activeUploading && (
          <div
            style={{
              width: '100%',
              marginBottom: '16px',
              padding: '10px 14px',
              backgroundColor: '#F7F6F5',
              border: '1px solid #E3E1DE',
              borderRadius: '8px',
            }}
          >
            <DifficultyMixSelector
              easyCount={easyCount}
              setEasyCount={setEasyCount}
              mediumCount={mediumCount}
              setMediumCount={setMediumCount}
              hardCount={hardCount}
              setHardCount={setHardCount}
            />
          </div>
        )}

        {/* Interactive Drop Area / Upload CTA */}
        {activeUploading ? (
          <div
            style={{
              width: '100%',
              padding: '20px',
              backgroundColor: '#F7F6F5',
              border: '1px solid #E3E1DE',
              borderRadius: '12px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
              marginBottom: '24px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={16} color="#000000" />
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#191919' }}>
                AI Assignment Extraction in Progress...
              </span>
            </div>
            <div style={{ fontSize: '12px', color: '#6B6966' }}>
              Extracting algorithms, generating starter templates, and creating automated test suites.
            </div>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            onClick={handleChooseFile}
            style={{
              width: '100%',
              padding: '28px 20px',
              backgroundColor: isDragOver ? '#F7F6F5' : '#FFFFFF',
              border: isDragOver ? '2px dashed #000000' : '2px dashed #E3E1DE',
              borderRadius: '12px',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
              marginBottom: '24px',
              transition: 'all 0.2s ease',
            }}
          >
            <button
              type="button"
              style={{
                backgroundColor: '#000000',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '6px',
                padding: '10px 24px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: 'none',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#262626')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#000000')}
            >
              <UploadCloud size={18} />
              <span>Upload PDF Notes</span>
            </button>
            <span style={{ fontSize: '12px', color: '#6B6966' }}>
              or drag & drop your lecture notes PDF directly here (up to 50MB)
            </span>
          </div>
        )}

        {/* Back to Home Button */}
        {onBackToHome && !activeUploading && (
          <button
            type="button"
            onClick={onBackToHome}
            style={{
              background: 'none',
              border: 'none',
              color: '#6B6966',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: '6px',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#000000';
              e.currentTarget.style.backgroundColor = '#F7F6F5';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = '#6B6966';
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <ArrowLeft size={14} />
            <span>Back to My Courses</span>
          </button>
        )}

        {/* 3 Value Pillars */}
        <div
          style={{
            width: '100%',
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '12px',
            marginTop: '32px',
            paddingTop: '24px',
            borderTop: '1px solid #E3E1DE',
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#191919', fontWeight: 700, fontSize: '12px' }}>
              <FileText size={14} color="#000000" />
              <span>1. Upload Notes</span>
            </div>
            <div style={{ fontSize: '11px', color: '#6B6966', lineHeight: '1.4' }}>
              Upload lecture slides, reading materials, or problem briefs.
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#191919', fontWeight: 700, fontSize: '12px' }}>
              <Sparkles size={14} color="#000000" />
              <span>2. AI Generation</span>
            </div>
            <div style={{ fontSize: '11px', color: '#6B6966', lineHeight: '1.4' }}>
              Automated extraction of algorithmic problems & test cases.
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#191919', fontWeight: 700, fontSize: '12px' }}>
              <Code2 size={14} color="#000000" />
              <span>3. Solve & Submit</span>
            </div>
            <div style={{ fontSize: '11px', color: '#6B6966', lineHeight: '1.4' }}>
              Write code in 6 languages and evaluate with live judge.
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};

export default EmptyCourseWorkspace;
