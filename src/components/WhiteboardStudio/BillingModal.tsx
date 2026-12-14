import React, { useEffect, useState } from 'react';
import { Check, Clock, Crown, Loader2, Sparkles, X } from 'lucide-react';
import api, { type BillingStatusDto } from '../../services/api';

interface BillingModalProps {
  isOpen: boolean;
  status: BillingStatusDto | null;
  quotaReason?: string | null;
  onClose: () => void;
}

const PLAN_FEATURES = [
  {
    name: 'Free',
    tagline: 'For everyday sketching & learning',
    price: '$0',
    period: '/ month',
    items: [
      '20 AI Whiteboard lessons / month',
      'Unlimited freehand Whiteboards',
      'PDF & course document upload',
      'All 8 export formats',
    ],
  },
  {
    name: 'Pro',
    tagline: 'For power learners & creators',
    price: '$12',
    period: '/ month',
    items: [
      'Unlimited AI Whiteboard lessons',
      'Unlimited freehand Whiteboards',
      'PDF & course document upload',
      'All 8 export formats + priority',
    ],
  },
] as const;

export const BillingModal: React.FC<BillingModalProps> = ({
  isOpen,
  status,
  quotaReason,
  onClose,
}) => {
  const [loadingAction, setLoadingAction] = useState<'checkout' | 'portal' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loadingAction) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, loadingAction, onClose]);

  if (!isOpen) return null;

  const isPro = status?.plan?.toUpperCase() === 'PRO';
  const isUpgradeAvailable = Boolean(status?.providerConfigured);
  const used = status?.aiLessonsUsed ?? 0;
  const limit = status?.aiLessonsLimit ?? 20;
  const remaining = Math.max(0, limit - used);
  const usagePct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  const handleAction = async (kind: 'checkout' | 'portal') => {
    setErrorMsg(null);
    setLoadingAction(kind);
    try {
      const origin = window.location.origin;
      const { url } =
        kind === 'checkout'
          ? await api.createCheckoutSession(origin)
          : await api.createBillingPortalSession(origin);
      if (url) {
        window.location.assign(url);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open billing checkout.');
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <div
      className="bsl-modal-backdrop"
      onClick={() => { if (!loadingAction) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="billing-modal-title"
    >
      <div
        className="bsl-modal-card"
        style={{
          width: 'min(780px, 100%)',
          maxWidth: '780px',
          borderRadius: '18px',
          padding: '24px 26px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
          boxShadow: '0 24px 64px rgba(15, 23, 42, 0.16), 0 4px 14px rgba(15, 23, 42, 0.06)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: '10px',
                background: isPro ? '#FFFBEB' : '#F7F6F3',
                border: `1px solid ${isPro ? '#FDE68A' : 'rgba(55,53,47,0.1)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Crown size={17} color={isPro ? '#D97706' : '#191919'} />
            </div>
            <div>
              <h2 id="billing-modal-title" style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#191919', letterSpacing: '-0.02em' }}>
                Plans &amp; Usage
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#6B6966' }}>
                Manage your Whiteboard plan and monthly AI generation allowance.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="bsl-modal-close"
            disabled={Boolean(loadingAction)}
            onClick={onClose}
            aria-label="Close billing modal"
          >
            <X size={16} />
          </button>
        </div>

        {quotaReason && (
          <div className="bsl-banner bsl-banner--danger" role="alert" style={{ fontSize: '12.5px', borderRadius: '10px' }}>
            {quotaReason}
          </div>
        )}

        {errorMsg && (
          <div className="bsl-banner bsl-banner--danger" role="alert" style={{ fontSize: '12.5px', borderRadius: '10px' }}>
            {errorMsg}
          </div>
        )}

        {/* Usage Meter Card */}
        <div
          style={{
            padding: '13px 16px',
            borderRadius: '12px',
            background: '#FBFBF9',
            border: '1px solid rgba(55, 53, 47, 0.1)',
            display: 'flex',
            flexDirection: 'column',
            gap: '9px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12.5px' }}>
            <span style={{ color: '#5C5A55' }}>
              <strong style={{ color: '#191919' }}>{used}</strong>
              {isPro || limit < 0 ? ' AI Whiteboards generated' : ` of ${limit} AI Whiteboards used this month`}
            </span>
            <span
              style={{
                fontSize: '11.5px',
                fontWeight: 600,
                color: isPro ? '#047857' : remaining === 0 ? '#DC2626' : '#5C5A55',
              }}
            >
              {isPro || limit < 0 ? 'Unlimited' : `${remaining} remaining`}
            </span>
          </div>
          {!isPro && limit > 0 && (
            <div style={{ width: '100%', height: '6px', borderRadius: '999px', background: 'rgba(55, 53, 47, 0.09)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${usagePct}%`,
                  height: '100%',
                  borderRadius: '999px',
                  background: usagePct >= 100 ? '#DC2626' : usagePct >= 80 ? '#D97706' : '#191919',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
          )}
        </div>

        {/* Side-by-Side Horizontal Plan Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '16px', alignItems: 'stretch' }}>
          {PLAN_FEATURES.map((tier) => {
            const isTierPro = tier.name === 'Pro';
            const isCurrent = isTierPro ? isPro : !isPro;
            return (
              <div
                key={tier.name}
                style={{
                  border: isTierPro ? '1.5px solid #191919' : '1px solid rgba(55, 53, 47, 0.12)',
                  borderRadius: '14px',
                  padding: '20px',
                  background: isTierPro ? '#FBFBF9' : '#FFFFFF',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '16px',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '16px', fontWeight: 700, color: '#191919' }}>{tier.name}</span>
                    {isCurrent ? (
                      <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 9px', borderRadius: '999px', background: '#191919', color: '#FFFFFF' }}>
                        Current
                      </span>
                    ) : isTierPro ? (
                      <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 9px', borderRadius: '999px', background: '#EFECE6', color: '#5C5A55' }}>
                        Unlimited
                      </span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: '12px', color: '#6B6966', marginBottom: '12px' }}>{tier.tagline}</div>

                  <div style={{ marginBottom: '14px' }}>
                    <span style={{ fontSize: '30px', fontWeight: 800, color: '#191919', letterSpacing: '-0.03em' }}>{tier.price}</span>
                    <span style={{ fontSize: '12.5px', color: '#6B6966', marginLeft: '4px' }}>{tier.period}</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                    {tier.items.map((item) => (
                      <div key={item} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: '#37352F' }}>
                        <Check size={14} color="#059669" style={{ flexShrink: 0 }} />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {isTierPro ? (
                  isPro || status?.hasSubscription ? (
                    <button
                      type="button"
                      disabled={Boolean(loadingAction)}
                      onClick={() => void handleAction('portal')}
                      style={{
                        width: '100%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '7px',
                        padding: '9px 14px',
                        borderRadius: '9px',
                        border: '1px solid #191919',
                        background: '#191919',
                        color: '#FFFFFF',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: loadingAction ? 'wait' : 'pointer',
                      }}
                    >
                      {loadingAction === 'portal' ? <Loader2 size={13} className="animate-spin" /> : <Crown size={13} />}
                      <span>{loadingAction === 'portal' ? 'Opening Portal…' : 'Manage Billing'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!isUpgradeAvailable || Boolean(loadingAction)}
                      onClick={() => void handleAction('checkout')}
                      style={{
                        width: '100%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '7px',
                        padding: '9px 14px',
                        borderRadius: '9px',
                        border: '1px solid #191919',
                        background: '#191919',
                        color: '#FFFFFF',
                        fontSize: '13px',
                        fontWeight: 600,
                        opacity: isUpgradeAvailable ? 1 : 0.45,
                        cursor: isUpgradeAvailable ? 'pointer' : 'not-allowed',
                      }}
                    >
                      {loadingAction === 'checkout' ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : isUpgradeAvailable ? (
                        <Sparkles size={13} />
                      ) : (
                        <Clock size={13} />
                      )}
                      <span>
                        {loadingAction === 'checkout'
                          ? 'Redirecting…'
                          : isUpgradeAvailable
                            ? 'Upgrade to Pro'
                            : 'Upgrade Coming Soon'}
                      </span>
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    disabled
                    style={{
                      width: '100%',
                      padding: '9px 14px',
                      borderRadius: '9px',
                      border: '1px solid rgba(55, 53, 47, 0.14)',
                      background: '#F7F6F3',
                      color: '#6B6966',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'default',
                    }}
                  >
                    {isCurrent ? 'Your Current Plan' : 'Included'}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Calm Early-Access Callout */}
        {!isPro && !isUpgradeAvailable && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '11px 14px',
              borderRadius: '10px',
              background: '#F7F6F3',
              border: '1px solid rgba(55, 53, 47, 0.09)',
              fontSize: '12.5px',
              color: '#5C5A55',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
              <Clock size={14} color="#6B6966" style={{ flexShrink: 0 }} />
              <span>
                Pro upgrades are currently limited — we’ll let you know as soon as it’s available.
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="wb-studio-header-pill"
              style={{ flexShrink: 0, fontSize: '12px', padding: '5px 12px' }}
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default BillingModal;
