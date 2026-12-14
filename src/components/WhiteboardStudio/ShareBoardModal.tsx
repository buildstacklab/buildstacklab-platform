import React, { useEffect, useState } from 'react';
import { Check, Copy, Globe, Loader2, Lock, Share2, X } from 'lucide-react';
import api, { type ShareStatusDto } from '../../services/api';

interface ShareBoardModalProps {
  isOpen: boolean;
  boardType: 'lesson' | 'canvas';
  boardId: string;
  boardTitle: string;
  onClose: () => void;
}

export const ShareBoardModal: React.FC<ShareBoardModalProps> = ({
  isOpen,
  boardType,
  boardId,
  boardTitle,
  onClose,
}) => {
  const [status, setStatus] = useState<ShareStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !boardId) return;
    let cancelled = false;
    void api
      .getShareStatus(boardType, boardId)
      .then((res) => {
        if (!cancelled) setStatus(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load share status.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, boardType, boardId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !toggling) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, toggling, onClose]);

  if (!isOpen) return null;

  const shareUrl =
    status?.isPublic && status.shareToken
      ? `${window.location.origin}/#/share/${status.shareToken}`
      : '';

  const handleToggleShare = async (enable: boolean) => {
    setErrorMsg(null);
    setToggling(true);
    try {
      const next = enable
        ? await api.enableBoardShare(boardType, boardId)
        : await api.revokeBoardShare(boardType, boardId);
      setStatus(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update sharing settings.');
    } finally {
      setToggling(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Could not copy link to clipboard.');
    }
  };

  return (
    <div
      className="bsl-modal-backdrop"
      onClick={() => { if (!toggling) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-board-modal-title"
    >
      <div
        className="bsl-modal-card"
        style={{
          width: 'min(480px, 100%)',
          maxWidth: '480px',
          borderRadius: '16px',
          padding: '22px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
            <Share2 size={16} color="#191919" style={{ flexShrink: 0 }} />
            <h2 id="share-board-modal-title" style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#191919', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Share “{boardTitle}”
            </h2>
          </div>
          <button
            type="button"
            className="bsl-modal-close"
            disabled={toggling}
            onClick={onClose}
            aria-label="Close share modal"
          >
            <X size={16} />
          </button>
        </div>

        {errorMsg && (
          <div className="bsl-banner bsl-banner--danger" role="alert" style={{ fontSize: '12px' }}>
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '14px 0', fontSize: '13px', color: '#6B6966' }}>
            <Loader2 size={15} className="animate-spin" />
            <span>Checking share status…</span>
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '12px 14px',
                borderRadius: '11px',
                background: '#FBFBF9',
                border: '1px solid rgba(55, 53, 47, 0.1)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {status?.isPublic ? (
                  <Globe size={16} color="#059669" />
                ) : (
                  <Lock size={16} color="#6B6966" />
                )}
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
                    {status?.isPublic ? 'Anyone with the link can view' : 'Private to your workspace'}
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#6B6966' }}>
                    {status?.isPublic
                      ? 'Read-only view — no login required'
                      : 'Publish a read-only link to share this board'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={toggling}
                onClick={() => void handleToggleShare(!status?.isPublic)}
                className="wb-studio-header-pill"
                style={{
                  background: status?.isPublic ? '#FFFFFF' : '#191919',
                  borderColor: status?.isPublic ? 'rgba(55,53,47,0.16)' : '#191919',
                  color: status?.isPublic ? '#DC2626' : '#FFFFFF',
                  flexShrink: 0,
                }}
              >
                {toggling ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : status?.isPublic ? (
                  'Make Private'
                ) : (
                  'Create Link'
                )}
              </button>
            </div>

            {shareUrl && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  aria-label="Public share link"
                  onFocus={(e) => e.target.select()}
                  className="bsl-input"
                  style={{ flex: 1, fontSize: '12px', background: '#F7F6F3', padding: '8px 10px' }}
                />
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="wb-studio-header-pill"
                  style={{ background: '#191919', borderColor: '#191919', color: '#FFFFFF', flexShrink: 0, padding: '8px 12px' }}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ShareBoardModal;
