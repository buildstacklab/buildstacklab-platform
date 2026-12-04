import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Check, RefreshCw, Search, Shield, ExternalLink } from 'lucide-react';
import api from '../../../services/api';

interface OpenApiOperation {
  key: string;
  method: string;
  path: string;
  summary: string;
  operationId: string;
  tags: string[];
  params: Array<{ name: string; in: string; required?: boolean }>;
  hasBody: boolean;
}

const METHOD_COLORS: Record<string, { bg: string; fg: string }> = {
  GET: { bg: '#EFF6FF', fg: '#1D4ED8' },
  POST: { bg: '#ECFDF5', fg: '#047857' },
  PUT: { bg: '#FFFBEB', fg: '#B45309' },
  PATCH: { bg: '#FDF4FF', fg: '#A21CAF' },
  DELETE: { bg: '#FEF2F2', fg: '#B91C1C' },
};

export const OpenApiContractExplorer: React.FC = () => {
  const [spec, setSpec] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadSpec = async () => {
    setLoading(true);
    const data = await api.getOpenApiSpec();
    setSpec(data);
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    void api.getOpenApiSpec().then((data) => {
      if (!active) return;
      setSpec(data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const operations = useMemo<OpenApiOperation[]>(() => {
    const paths = (spec?.paths as Record<string, Record<string, Record<string, unknown>>>) || {};
    const list: OpenApiOperation[] = [];
    for (const [path, methods] of Object.entries(paths)) {
      if (!methods || typeof methods !== 'object') continue;
      for (const [method, rawOp] of Object.entries(methods)) {
        const upper = method.toUpperCase();
        if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(upper)) continue;
        const params = Array.isArray(rawOp.parameters)
          ? rawOp.parameters.map((p: Record<string, unknown>) => ({
              name: String(p.name || ''),
              in: String(p.in || 'query'),
              required: Boolean(p.required),
            }))
          : [];
        list.push({
          key: `${upper} ${path}`,
          method: upper,
          path,
          summary: String(rawOp.summary || rawOp.description || ''),
          operationId: String(rawOp.operationId || ''),
          tags: Array.isArray(rawOp.tags) ? rawOp.tags.map(String) : [],
          params,
          hasBody: Boolean(rawOp.requestBody),
        });
      }
    }
    return list.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  }, [spec]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return operations;
    return operations.filter(
      (op) =>
        op.path.toLowerCase().includes(q) ||
        op.method.toLowerCase().includes(q) ||
        op.operationId.toLowerCase().includes(q) ||
        op.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [operations, query]);

  const handleCopySnippet = (op: OpenApiOperation) => {
    const snippet = op.hasBody
      ? `await client.request('${op.method}', '${op.path}', { body: {} });`
      : `await client.request('${op.method}', '${op.path}');`;
    navigator.clipboard?.writeText(snippet).catch(() => {});
    setCopiedKey(op.key);
    setTimeout(() => setCopiedKey(null), 1400);
  };

  if (loading) {
    return <div style={{ fontSize: '12px', color: '#6B6966', padding: '16px 0' }}>Loading live OpenAPI spec from /v3/api-docs...</div>;
  }

  if (!spec) {
    return (
      <div style={{ fontSize: '12px', color: '#B91C1C', padding: '12px', backgroundColor: '#FEF2F2', borderRadius: '6px' }}>
        Could not load <code>/v3/api-docs</code>. Ensure the backend service is running on port 8080.
      </div>
    );
  }

  const info = (spec.info as Record<string, string>) || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', paddingBottom: '8px', borderBottom: '1px solid #E3E1DE' }}>
        <div>
          <div style={{ fontSize: '13px', fontWeight: 700, color: '#191919' }}>
            {info.title || 'OpenAPI Spec'} <span style={{ fontSize: '11px', fontWeight: 600, color: '#6B6966' }}>({info.version || 'v1'})</span>
          </div>
          <div style={{ fontSize: '11px', color: '#6B6966', display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
            <span>{operations.length} live endpoints</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
              <Shield size={11} /> Bearer JWT (`bearerAuth`)
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <a
            href="/swagger-ui/index.html"
            target="_blank"
            rel="noreferrer"
            className="bsl-btn bsl-btn-secondary"
            style={{ fontSize: '11px', padding: '4px 8px', textDecoration: 'none' }}
          >
            <ExternalLink size={11} />
            <span>Swagger UI</span>
          </a>
          <button
            type="button"
            onClick={() => void loadSpec()}
            className="bsl-btn bsl-btn-secondary"
            style={{ fontSize: '11px', padding: '4px 8px' }}
          >
            <RefreshCw size={11} />
          </button>
        </div>
      </div>

      <div style={{ position: 'relative' }}>
        <Search size={13} color="#6B6966" style={{ position: 'absolute', left: '10px', top: '9px' }} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter routes (e.g. /api/courses, POST, draft)..."
          style={{
            width: '100%',
            padding: '7px 10px 7px 30px',
            fontSize: '12px',
            borderRadius: '6px',
            border: '1px solid #E3E1DE',
            backgroundColor: '#FFFFFF',
            color: '#191919',
            boxSizing: 'border-box',
          }}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {filtered.map((op) => {
          const badge = METHOD_COLORS[op.method] || { bg: '#F3F4F6', fg: '#374151' };
          const isOpen = expandedKey === op.key;
          return (
            <div key={op.key} style={{ border: '1px solid #E3E1DE', borderRadius: '6px', backgroundColor: '#FFFFFF', overflow: 'hidden' }}>
              <div
                onClick={() => setExpandedKey(isOpen ? null : op.key)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 10px', cursor: 'pointer', gap: '8px' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                  <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', backgroundColor: badge.bg, color: badge.fg, fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                    {op.method}
                  </span>
                  <code style={{ fontSize: '11.5px', color: '#191919', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {op.path}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCopySnippet(op);
                  }}
                  title="Copy SDK request snippet"
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#6B6966', padding: '2px', flexShrink: 0 }}
                >
                  {copiedKey === op.key ? <Check size={13} color="#047857" /> : <Copy size={13} />}
                </button>
              </div>

              {isOpen && (
                <div style={{ borderTop: '1px solid #F1EFEA', backgroundColor: '#FAF9F7', padding: '8px 10px', fontSize: '11px', color: '#475569', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {op.operationId && (
                    <div><strong>Operation:</strong> <code>{op.operationId}</code></div>
                  )}
                  {op.params.length > 0 && (
                    <div>
                      <strong>Params:</strong>{' '}
                      {op.params.map((p) => `${p.name} (${p.in}${p.required ? ', required' : ''})`).join(', ')}
                    </div>
                  )}
                  <div><strong>JSON Body:</strong> {op.hasBody ? 'Yes (requestBody)' : 'None'}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default OpenApiContractExplorer;
