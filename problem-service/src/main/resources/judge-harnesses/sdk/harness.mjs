import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const cfg = JSON.parse(fs.readFileSync('./cases.json', 'utf8'));
const logs = [];
const httpState = { queue: [], requests: [] };

const maskHeaderVal = (k, v) =>
  k.toLowerCase() === 'authorization' ? String(v).slice(0, 14) + '***' : String(v);

const normalizeHeaders = (raw) => {
  const out = {};
  if (!raw) return out;
  if (typeof raw.forEach === 'function') {
    raw.forEach((v, k) => { out[k.toLowerCase()] = String(v); });
  } else if (Array.isArray(raw)) {
    for (const [k, v] of raw) out[String(k).toLowerCase()] = String(v);
  } else {
    for (const [k, v] of Object.entries(raw)) {
      if (v !== undefined && v !== null) out[k.toLowerCase()] = String(v);
    }
  }
  return out;
};

const serializeBody = (body) => {
  if (body == null) return '';
  if (typeof body === 'string') return body;
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    return JSON.stringify(Array.from(body.entries()).map(([k, v]) => [
      k, typeof v === 'string' ? v : `[File:${v?.name || 'blob'}]`
    ]));
  }
  return String(body);
};

if (cfg.enableMockFetch) {
  globalThis.fetch = async (input, init = {}) => {
    const isReq = typeof Request !== 'undefined' && input instanceof Request;
    const method = (init.method || (isReq ? input.method : 'GET')).toUpperCase();
    const url = typeof input === 'string' ? input : (input instanceof URL ? input.toString() : input.url);
    const headers = { ...(isReq ? normalizeHeaders(input.headers) : {}), ...normalizeHeaders(init.headers) };
    const body = serializeBody(init.body);
    const nextSpec = httpState.queue.length > 0
      ? httpState.queue.shift()
      : { status: 200, body: { ok: true }, headers: { 'content-type': 'application/json' } };

    const status = nextSpec?.throwError ? 0 : (nextSpec?.status ?? 200);
    httpState.requests.push({ method, url, headers, body, status });
    const authHint = headers.authorization ? ` [Authorization: ${maskHeaderVal('authorization', headers.authorization)}]` : '';
    if (logs.length < 40) logs.push(`${method} ${url}${authHint} -> ${nextSpec?.throwError ? 'ERR:' + nextSpec.throwError : status}`);

    if (nextSpec?.throwError) {
      throw new Error(nextSpec.throwError);
    }
    const respHeaders = nextSpec?.headers ?? { 'content-type': 'application/json' };
    const rawBody = nextSpec?.body;
    const respBody = status === 204 || status === 304 || rawBody === undefined
      ? null
      : (typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody));
    return new Response(respBody, { status, headers: respHeaders });
  };
}

console.log = (...args) => {
  if (logs.length < 40) logs.push(args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' '));
};

const finish = (payload) => {
  process.stdout.write('\n' + cfg.resultMarker + '\n' + JSON.stringify(payload) + '\n');
  process.exit(0);
};

let userMod;
try {
  userMod = await import(pathToFileURL('./' + cfg.moduleFile).href);
} catch (err) {
  finish({ compileError: err?.message || String(err), logs, results: [] });
}

let customHarness = null;
if (cfg.customHarnessFile) {
  try {
    customHarness = await import(pathToFileURL('./' + cfg.customHarnessFile).href);
  } catch (err) {
    finish({ compileError: 'Test harness error: ' + (err?.message || String(err)), logs, results: [] });
  }
}

const deepEqual = (a, b) => {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    return deepEqual(ka, kb) && ka.every(k => deepEqual(a[k], b[k]));
  }
  return false;
};

const compareExpected = (actual, expectedStr) => {
  if (deepEqual(actual, expectedStr)) return true;
  try {
    if (deepEqual(actual, JSON.parse(expectedStr))) return true;
  } catch {}
  return String(actual).trim() === String(expectedStr).trim();
};

const priorityRe = cfg.classPriorityRegex ? new RegExp(cfg.classPriorityRegex, 'i') : null;

const instantiateAndResolve = (spec) => {
  const targetName = spec?.method || cfg.expectedMethod;
  if (targetName && typeof userMod[targetName] === 'function') {
    return (...a) => userMod[targetName](...a);
  }
  const entries = Object.entries(userMod).filter(([, v]) => typeof v === 'function');
  entries.sort(([a, ca], [b, cb]) => {
    const score = (n, C) => {
      if (C.prototype instanceof Error || /Error$/i.test(n)) return 99;
      if (n === 'default') return 0;
      return priorityRe && priorityRe.test(n) ? 1 : 2;
    };
    return score(a, ca) - score(b, cb);
  });
  for (const [, Ctor] of entries) {
    let ctorArgs;
    if (Array.isArray(spec?.ctorArgs)) {
      ctorArgs = spec.ctorArgs;
    } else if (spec?.config) {
      ctorArgs = [spec.config];
    } else if (cfg.enableMockFetch) {
      ctorArgs = [{
        baseUrl: spec?.baseUrl || 'https://api.buildstacklab.test',
        ...(spec?.token ? { token: spec.token, getToken: () => spec.token } : {}),
      }];
    } else {
      ctorArgs = [];
    }
    let inst;
    try {
      inst = new Ctor(...ctorArgs);
    } catch {
      try { inst = new Ctor(); } catch { continue; }
    }
    const proto = Object.getPrototypeOf(inst);
    const methods = proto ? Object.getOwnPropertyNames(proto).filter(m => m !== 'constructor' && typeof inst[m] === 'function') : [];
    if (targetName && typeof inst[targetName] === 'function') return inst[targetName].bind(inst);
    if (methods.length > 0) return inst[methods[0]].bind(inst);
  }
  return entries.length > 0 ? (...a) => entries[0][1](...a) : null;
};

const parseKeyValArgs = (input) => {
  const scope = {};
  const parts = input.split(/,(?=\s*[a-zA-Z_]\w*\s*=)/).map(p => p.trim()).filter(Boolean);
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      try { scope[k] = JSON.parse(v); } catch { scope[k] = Function('"use strict"; return (' + v + ')')(); }
    }
  }
  return Object.values(scope);
};

const verifyContractExpectations = (expectSpec, actual, caughtErr) => {
  if (!expectSpec) return { ok: !caughtErr, actual: caughtErr ? `Error: ${caughtErr.message}` : JSON.stringify(actual) };
  if (expectSpec.throws) {
    if (!caughtErr) return { ok: false, actual: `Expected error, got: ${JSON.stringify(actual)}` };
    const errStatus = caughtErr.status ?? caughtErr.statusCode;
    if (expectSpec.errorStatus !== undefined && errStatus !== expectSpec.errorStatus) {
      return { ok: false, actual: `Expected status ${expectSpec.errorStatus}, got status ${errStatus}` };
    }
    if (expectSpec.errorMessageContains && !String(caughtErr.message).includes(expectSpec.errorMessageContains)) {
      return { ok: false, actual: `Unexpected error message: ${caughtErr.message}` };
    }
    if (cfg.enableMockFetch && expectSpec.callCount !== undefined && httpState.requests.length !== expectSpec.callCount) {
      return { ok: false, actual: `Expected ${expectSpec.callCount} HTTP calls, saw ${httpState.requests.length}` };
    }
    return { ok: true, actual: caughtErr.name + (errStatus !== undefined ? `(${errStatus})` : `: ${caughtErr.message}`) };
  }
  if (caughtErr) return { ok: false, actual: `Error: ${caughtErr.message}` };
  if (cfg.enableMockFetch) {
    if (expectSpec.callCount !== undefined && httpState.requests.length !== expectSpec.callCount) {
      return { ok: false, actual: `Expected ${expectSpec.callCount} HTTP calls, saw ${httpState.requests.length}` };
    }
    if (expectSpec.minCalls !== undefined && httpState.requests.length < expectSpec.minCalls) {
      return { ok: false, actual: `Expected >= ${expectSpec.minCalls} HTTP calls, saw ${httpState.requests.length}` };
    }
    if (expectSpec.method || expectSpec.urlContains || expectSpec.urlEquals || expectSpec.header || expectSpec.noHeader || expectSpec.query || expectSpec.bodyContains) {
      const idx = expectSpec.requestIndex ?? (httpState.requests.length - 1);
      const req = httpState.requests[idx];
      if (!req) return { ok: false, actual: 'No HTTP request recorded' };
      if (expectSpec.method && req.method !== expectSpec.method.toUpperCase()) {
        return { ok: false, actual: `Expected ${expectSpec.method}, got ${req.method}` };
      }
      if (expectSpec.urlContains && !req.url.includes(expectSpec.urlContains)) {
        return { ok: false, actual: `URL "${req.url}" missing "${expectSpec.urlContains}"` };
      }
      if (expectSpec.urlEquals && req.url !== expectSpec.urlEquals) {
        return { ok: false, actual: `Expected URL "${expectSpec.urlEquals}", got "${req.url}"` };
      }
      if (expectSpec.header) {
        for (const [hk, hv] of Object.entries(expectSpec.header)) {
          if (req.headers[hk.toLowerCase()] !== String(hv)) {
            return { ok: false, actual: `Header ${hk}: expected "${hv}", got "${req.headers[hk.toLowerCase()] ?? 'missing'}"` };
          }
        }
      }
      if (expectSpec.noHeader) {
        for (const hk of [].concat(expectSpec.noHeader)) {
          if (hk.toLowerCase() in req.headers) {
            return { ok: false, actual: `Header ${hk} should not be sent` };
          }
        }
      }
      if (expectSpec.query) {
        const sp = new URL(req.url, 'https://api.buildstacklab.test').searchParams;
        for (const [qk, qv] of Object.entries(expectSpec.query)) {
          if (sp.get(qk) !== String(qv)) {
            return { ok: false, actual: `Query ${qk}: expected "${qv}", got "${sp.get(qk)}"` };
          }
        }
      }
      if (expectSpec.bodyContains && !req.body.includes(String(expectSpec.bodyContains))) {
        return { ok: false, actual: `Request body missing "${expectSpec.bodyContains}"` };
      }
    }
  }
  if (expectSpec.result !== undefined && !deepEqual(actual, expectSpec.result)) {
    return { ok: false, actual: JSON.stringify(actual) };
  }
  return { ok: true, actual: actual !== undefined ? JSON.stringify(actual) : 'PASS' };
};

const resolveCustomHarnessFn = () => {
  if (!customHarness) return null;
  if (typeof customHarness.runTestCase === 'function') return customHarness.runTestCase;
  if (typeof customHarness.runSdkTestCase === 'function') return customHarness.runSdkTestCase;
  if (typeof customHarness.default === 'function') return customHarness.default;
  return null;
};

const normalizeCustomResult = (customOut, tc) => {
  if (typeof customOut === 'boolean') {
    return { passed: customOut, actual: customOut ? (tc.expected || 'PASS') : 'Failed' };
  }
  if (customOut === undefined) {
    return { passed: true, actual: tc.expected || 'PASS' };
  }
  if (customOut !== null && typeof customOut === 'object' && 'passed' in customOut) {
    const passed = Boolean(customOut.passed);
    return {
      passed,
      actual: String(customOut.actual ?? (passed ? (tc.expected || 'PASS') : 'Failed')),
    };
  }
  return {
    passed: compareExpected(customOut, tc.expected),
    actual: JSON.stringify(customOut),
  };
};

const harnessFn = resolveCustomHarnessFn();
const results = [];
for (const tc of cfg.testCases) {
  httpState.requests = [];
  httpState.queue = [];
  const t0 = performance.now();
  try {
    if (harnessFn) {
      const customOut = await harnessFn(userMod, tc, cfg.enableMockFetch ? httpState : { logs });
      const normalized = normalizeCustomResult(customOut, tc);
      results.push({
        id: tc.id,
        passed: normalized.passed,
        actual: normalized.actual,
        executionTimeMs: Math.round((performance.now() - t0) * 10) / 10,
      });
      continue;
    }
    const trimmed = (tc.input || '').trim();
    let spec = null;
    if (trimmed.startsWith('{')) {
      try { spec = JSON.parse(trimmed); } catch {}
    }
    if (spec) {
      if (cfg.enableMockFetch) {
        const queued = Array.isArray(spec.mockResponses) ? spec.mockResponses : (spec.mockResponse ? [spec.mockResponse] : []);
        httpState.queue.push(...queued);
      }
      const fn = instantiateAndResolve(spec);
      if (!fn) {
        results.push({ id: tc.id, passed: false, actual: cfg.noCallableMessage, executionTimeMs: 0 });
        continue;
      }
      const args = Array.isArray(spec.args) ? spec.args : [];
      let ret;
      let caught = null;
      try { ret = await fn(...args); } catch (e) { caught = e; }
      const check = spec.expect
        ? verifyContractExpectations(spec.expect, ret, caught)
        : { ok: !caught && compareExpected(ret, tc.expected), actual: caught ? `Error: ${caught.message}` : JSON.stringify(ret) };
      results.push({ id: tc.id, passed: check.ok, actual: check.actual, executionTimeMs: Math.round((performance.now() - t0) * 10) / 10 });
    } else {
      const fn = instantiateAndResolve(null);
      if (!fn) {
        results.push({ id: tc.id, passed: false, actual: cfg.noCallableMessage, executionTimeMs: 0 });
        continue;
      }
      const args = parseKeyValArgs(trimmed);
      const ret = await fn(...args);
      const ok = compareExpected(ret, tc.expected);
      results.push({ id: tc.id, passed: ok, actual: JSON.stringify(ret), executionTimeMs: Math.round((performance.now() - t0) * 10) / 10 });
    }
  } catch (err) {
    results.push({ id: tc.id, passed: false, actual: 'Error: ' + (err?.message || String(err)), executionTimeMs: 0 });
  }
}

finish({ compileError: null, logs, results });
