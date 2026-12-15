#!/usr/bin/env python3
"""
Lightweight CPU worker for TeachingBoard LLM-generated SVG Assets.
Implements the 4-stage Generate -> Verify & Extract -> Visual Critique/Repair -> Register loop.

Modes:
  --mode queue : Claims pending SVG misses from Spring Boot (/backfill-queue/claim, renderType=SVG)
                 and uploads sanitized SVG + grounded 0..1000 anchors (/register).
  --mode seed  : Reads a local JSONL file of canonical concepts and writes .svg, .json, and
                 _annotated.png locally (with optional --register to upload to backend).
"""

from __future__ import annotations

import argparse
import base64
import json
import logging
import os
import random
import re
import signal
import socket
import sys
import tempfile
import threading
import time
import xml.etree.ElementTree as ET
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("svg_asset_worker")

MAX_SVG_BYTES = 512 * 1024
MAX_ELEMENTS = 2500
MAX_DEPTH = 24

ALLOWED_TAGS = {
    "svg", "g", "path", "rect", "circle", "ellipse", "line",
    "polyline", "polygon", "defs", "marker", "lineargradient", "radialgradient", "stop",
}
ALLOWED_ATTRS = {
    "id", "viewbox", "width", "height", "xmlns",
    "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
    "opacity", "fill-opacity", "stroke-opacity", "transform",
    "d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "points",
    "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform",
    "markerwidth", "markerheight", "refx", "refy", "orient",
    "marker-start", "marker-mid", "marker-end", "data-anchor", "href",
}
ALLOWED_DOMAINS = {
    "physics", "biology", "chemistry", "cs", "engineering",
    "mechanics", "medicine", "math", "economics", "earth", "general",
}

SVG_SYSTEM_PROMPT = """You are an expert technical illustrator generating clean, textbook-grade whiteboard SVG diagrams.
Output ONLY raw <svg>...</svg> XML (no markdown fences, no commentary).

STRICT CONTRACT:
1. Root element: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">
2. Transparent background ONLY: NEVER draw a full-canvas white or colored background <rect>.
3. Allowed tags ONLY: svg, g, path, rect, circle, ellipse, line, polyline, polygon, defs, marker, linearGradient, radialGradient, stop.
4. FORBIDDEN: <text>, <tspan>, <style>, <use>, <image>, <script>, <foreignObject>, and ALL inline style="..." attributes. Use presentation attributes only.
5. Theme-safe palette: primary linework in dark ink (#111111, stroke-width 2.5 to 4.5, stroke-linecap="round", stroke-linejoin="round"), restrained low-opacity semantic fills (fill-opacity 0.08 to 0.25) or subtle accents (#2563eb, #dc2626, #d97706, #16a34a).
6. Semantic anchors: wrap EVERY requested anchor's visual geometry in <g id="anchor_<key>" data-anchor="<key>">...</g> inside safe margins [60..940].
7. Artwork must span at least 45% of the 1000x1000 canvas with clean spacing and connected wires/arrows."""


@dataclass
class SvgJob:
    canonical_key: str
    prompt_description: str
    requested_anchors: list[str]
    domain_tag: str = "general"
    svg_text: str | None = None
    anchors: dict[str, dict[str, Any]] = field(default_factory=dict)
    attempt: int = 0
    error: str | None = None


class TeachingBoardSvgClient:
    def __init__(self, base_url: str, worker_key: str, timeout: int = 30) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update({"X-Asset-Worker-Key": worker_key})
        retry = Retry(total=3, backoff_factor=1.0, status_forcelist=(502, 503, 504), allowed_methods=("POST",))
        adapter = HTTPAdapter(max_retries=retry)
        self.session.mount("http://", adapter)
        self.session.mount("https://", adapter)

    def claim_svg(self, worker_id: str, limit: int, lease_seconds: int) -> list[SvgJob]:
        url = f"{self.base_url}/api/internal/asset-worker/backfill-queue/claim"
        resp = self.session.post(
            url,
            json={"workerId": worker_id, "limit": limit, "leaseSeconds": lease_seconds, "renderType": "SVG"},
            timeout=self.timeout,
        )
        resp.raise_for_status()
        jobs: list[SvgJob] = []
        for row in resp.json():
            raw_anchors = row.get("requestedAnchorsJson") or "[]"
            try:
                parsed = json.loads(raw_anchors) if isinstance(raw_anchors, str) else raw_anchors
                anchors = [str(a).strip() for a in parsed if str(a).strip()]
            except Exception:
                anchors = []
            jobs.append(SvgJob(
                canonical_key=row["canonicalKey"],
                prompt_description=row["promptDescription"],
                requested_anchors=anchors,
            ))
        return jobs

    def fail(self, canonical_key: str, error: str) -> None:
        url = f"{self.base_url}/api/internal/asset-worker/backfill-queue/{quote(canonical_key, safe='')}/fail"
        try:
            self.session.post(url, json={"error": error[:1000]}, timeout=self.timeout).raise_for_status()
        except Exception as exc:
            log.warning("Failed to report /fail for %s: %s", canonical_key, exc)

    def register(self, job: SvgJob, style_version: str = "v1") -> dict[str, Any]:
        assert job.svg_text is not None
        url = f"{self.base_url}/api/internal/asset-worker/register"
        clean_anchors = {
            k: {"x": float(v["x"]), "y": float(v["y"])}
            for k, v in job.anchors.items()
            if isinstance(v, dict) and "x" in v and "y" in v
        }
        metadata = {
            "canonicalKey": job.canonical_key,
            "domainTag": job.domain_tag if job.domain_tag in ALLOWED_DOMAINS else "general",
            "sourceType": "llm_svg",
            "styleVersion": style_version,
            "anchors": clean_anchors,
            "licenseCode": "OWNED",
            "attributionText": None,
            "alreadyClamped": True,
        }
        files = {
            "file": (f"{job.canonical_key}.svg", job.svg_text.encode("utf-8"), "image/svg+xml"),
            "metadata": (None, json.dumps(metadata), "application/json"),
        }
        resp = self.session.post(url, files=files, timeout=self.timeout)
        resp.raise_for_status()
        return resp.json() if resp.content else {"status": "ok"}


def extract_svg_block(raw: str) -> str:
    cleaned = re.sub(r"^```(?:xml|svg)?\s*|\s*```$", "", raw.strip(), flags=re.IGNORECASE | re.MULTILINE)
    start = cleaned.find("<svg")
    end = cleaned.rfind("</svg>")
    if start == -1 or end == -1:
        raise ValueError("LLM output did not contain a complete <svg>...</svg> block")
    return cleaned[start : end + len("</svg>")]


def validate_svg_xml(svg_text: str, requested_anchors: list[str]) -> list[str]:
    """Fast local XML + SvgSanitizer-parity check (runs at $0 before Playwright/VLM)."""
    errors: list[str] = []
    raw_bytes = svg_text.encode("utf-8")
    if not raw_bytes or len(raw_bytes) > MAX_SVG_BYTES:
        return [f"SVG byte size {len(raw_bytes)} out of bounds (1..{MAX_SVG_BYTES})"]
    try:
        root = ET.fromstring(svg_text)
    except ET.ParseError as exc:
        return [f"Invalid XML: {exc}"]

    if root.tag.split("}")[-1].lower() != "svg":
        return ["Root element must be <svg>"]

    found_anchors: set[str] = set()
    defined_ids: set[str] = set()
    referenced_ids: list[str] = []
    count = 0

    def walk(el: ET.Element, depth: int) -> None:
        nonlocal count
        if depth > MAX_DEPTH:
            errors.append(f"Nesting depth exceeds {MAX_DEPTH}")
            return
        count += 1
        if count > MAX_ELEMENTS:
            return
        tag = el.tag.split("}")[-1].lower()
        if tag not in ALLOWED_TAGS:
            errors.append(f"Disallowed tag <{tag}>")
        for attr_name, attr_val in el.attrib.items():
            name = attr_name.split("}")[-1].lower()
            val = attr_val.strip()
            if name not in ALLOWED_ATTRS:
                errors.append(f"Disallowed attribute '{name}' on <{tag}>")
            if name == "id" and val:
                defined_ids.add(val)
            if name == "data-anchor" and val:
                if val in found_anchors:
                    errors.append(f"Duplicate data-anchor '{val}' (merge into one <g>)")
                found_anchors.add(val)
            for m in re.finditer(r"url\(\s*['\"]?#([^)'\"\s]+)['\"]?\s*\)", val, re.IGNORECASE):
                referenced_ids.append(m.group(1))
        if tag == "rect":
            try:
                rw = float(el.attrib.get("width", "0"))
                rh = float(el.attrib.get("height", "0"))
                fill = el.attrib.get("fill", "none").strip().lower()
                if rw >= 920 and rh >= 920 and fill not in ("none", "transparent", ""):
                    errors.append("Full-canvas opaque background <rect> is forbidden")
            except ValueError:
                pass
        for child in el:
            walk(child, depth + 1)

    walk(root, 0)
    if count > MAX_ELEMENTS:
        errors.append(f"Element count {count} exceeds {MAX_ELEMENTS}")
    broken_refs = sorted({ref for ref in referenced_ids if ref not in defined_ids})
    if broken_refs:
        errors.append(f"Broken internal url(#id) references (missing id): {broken_refs}")
    missing = [a for a in requested_anchors if a not in found_anchors]
    if missing:
        errors.append(f"Missing required data-anchor groups: {missing}")
    return errors


_EXTRACT_JS = """() => {
  const svg = document.querySelector('svg');
  if (!svg) return { error: 'No <svg> element found' };
  const ctm = svg.getScreenCTM();
  if (!ctm) return { error: 'SVG getScreenCTM() returned null' };
  const rootInv = ctm.inverse();
  const toViewBox = (el, pt) => pt.matrixTransform(rootInv.multiply(el.getScreenCTM()));
  const anchors = {};
  for (const g of svg.querySelectorAll('[data-anchor]')) {
    const key = g.getAttribute('data-anchor');
    const b = g.getBBox();
    const corners = [
      new DOMPoint(b.x, b.y),
      new DOMPoint(b.x + b.width, b.y),
      new DOMPoint(b.x, b.y + b.height),
      new DOMPoint(b.x + b.width, b.y + b.height),
    ].map((p) => toViewBox(g, p));
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    anchors[key] = {
      x: Math.round((minX + maxX) / 2),
      y: Math.round((minY + maxY) / 2),
      bbox: [Math.round(minX), Math.round(minY), Math.round(maxX), Math.round(maxY)],
    };
  }
  const rb = svg.getBBox();
  return { anchors, rootBox: { x: rb.x, y: rb.y, w: rb.width, h: rb.height } };
}"""


class PlaywrightRenderer:
    """Lazy, reusable Playwright Chromium session with periodic recycle and idle teardown."""

    def __init__(self, recycle_every: int = 50, idle_close_seconds: float = 300.0) -> None:
        self.recycle_every = max(1, recycle_every)
        self.idle_close_seconds = max(30.0, idle_close_seconds)
        self._pw: Any = None
        self._browser: Any = None
        self._render_count = 0
        self._last_used = 0.0

    def new_page(self) -> Any:
        if self._browser is not None and self._render_count >= self.recycle_every:
            log.info("Recycling Chromium after %d renders", self._render_count)
            self.close()
        if self._browser is None:
            from playwright.sync_api import sync_playwright

            self._pw = sync_playwright().start()
            self._browser = self._pw.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
            self._render_count = 0
        self._render_count += 1
        self._last_used = time.monotonic()
        try:
            return self._browser.new_page(viewport={"width": 1000, "height": 1000})
        except Exception:
            # Reset wedged browser handle and retry once cleanly.
            self.close()
            from playwright.sync_api import sync_playwright

            self._pw = sync_playwright().start()
            self._browser = self._pw.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
            self._render_count = 1
            self._last_used = time.monotonic()
            return self._browser.new_page(viewport={"width": 1000, "height": 1000})

    def close_if_idle(self) -> None:
        if self._browser is not None and (time.monotonic() - self._last_used) >= self.idle_close_seconds:
            log.info("Closing idle Chromium after %.0fs", self.idle_close_seconds)
            self.close()

    def close(self) -> None:
        if self._browser is not None:
            try:
                self._browser.close()
            except Exception:
                pass
            self._browser = None
        if self._pw is not None:
            try:
                self._pw.stop()
            except Exception:
                pass
            self._pw = None
        self._render_count = 0


def verify_and_extract_playwright(
    svg_text: str,
    requested_anchors: list[str],
    out_dir: Path,
    canonical_key: str,
    renderer: PlaywrightRenderer | None = None,
) -> tuple[dict[str, dict[str, Any]], list[str], Path | None, Path | None]:
    """Stage 2: Renders SVG in headless Chromium, extracts 0..1000 anchors, and checks geometry."""
    xml_errors = validate_svg_xml(svg_text, requested_anchors)
    if xml_errors:
        return {}, xml_errors, None, None

    clean_path = out_dir / f"{canonical_key}_clean.png"
    annotated_path = out_dir / f"{canonical_key}_annotated.png"
    html = (
        "<!doctype html><html><body style='margin:0;background:#ffffff;width:1000px;height:1000px;overflow:hidden;'>"
        f"{svg_text}</body></html>"
    )

    owns_renderer = renderer is None
    active_renderer = renderer or PlaywrightRenderer()
    page = active_renderer.new_page()
    try:
        page.set_content(html, wait_until="load")
        data = page.evaluate(_EXTRACT_JS)
        if "error" in data:
            return {}, [data["error"]], None, None

        # Render on an opaque #FFFFFF backdrop so dark ink (#111111) stays visible to the VLM judge.
        page.screenshot(path=str(clean_path), omit_background=False)
        anchors: dict[str, dict[str, Any]] = data["anchors"]
        root_box = data["rootBox"]

        geo_errors: list[str] = []
        if root_box["w"] < 350 and root_box["h"] < 350:
            geo_errors.append(f"Artwork too small ({root_box['w']:.0f}x{root_box['h']:.0f}); must cover >=35% of 1000x1000")

        centers: list[tuple[str, float, float]] = []
        for key in requested_anchors:
            info = anchors.get(key)
            if not info:
                geo_errors.append(f"Anchor '{key}' not rendered")
                continue
            x1, y1, x2, y2 = info["bbox"]
            bw, bh = x2 - x1, y2 - y1
            # Allow thin horizontal/vertical layers (e.g. metal contacts, wires) while rejecting collapsed points.
            if max(bw, bh) < 24 or min(bw, bh) < 6:
                geo_errors.append(f"Anchor '{key}' bbox too small ({bw}x{bh})")
            if x1 < 20 or y1 < 20 or x2 > 980 or y2 > 980:
                geo_errors.append(f"Anchor '{key}' clipped near edge: bbox={info['bbox']}")
            centers.append((key, info["x"], info["y"]))

        for i in range(len(centers)):
            for j in range(i + 1, len(centers)):
                dist = ((centers[i][1] - centers[j][1]) ** 2 + (centers[i][2] - centers[j][2]) ** 2) ** 0.5
                if dist < 20:
                    geo_errors.append(f"Anchors '{centers[i][0]}' and '{centers[j][0]}' collapsed ({dist:.1f}px apart)")

        if geo_errors:
            return anchors, geo_errors, clean_path, None

        # Overlay red crosshairs + labels for Stage 3 visual judge
        page.evaluate(
            """(anchors) => {
              const svg = document.querySelector('svg');
              const ns = 'http://www.w3.org/2000/svg';
              for (const [k, v] of Object.entries(anchors)) {
                const c = document.createElementNS(ns, 'circle');
                c.setAttribute('cx', v.x); c.setAttribute('cy', v.y); c.setAttribute('r', '7');
                c.setAttribute('fill', '#ef4444'); c.setAttribute('stroke', '#ffffff'); c.setAttribute('stroke-width', '2');
                const t = document.createElementNS(ns, 'text');
                t.setAttribute('x', v.x + 10); t.setAttribute('y', v.y - 6);
                t.setAttribute('fill', '#dc2626'); t.setAttribute('font-size', '16'); t.setAttribute('font-family', 'monospace');
                t.textContent = k;
                svg.appendChild(c); svg.appendChild(t);
              }
            }""",
            anchors,
        )
        page.screenshot(path=str(annotated_path), omit_background=False)
    finally:
        try:
            page.close()
        except Exception:
            if not owns_renderer:
                active_renderer.close()
        if owns_renderer:
            active_renderer.close()

    return anchors, [], clean_path, annotated_path


def _parse_retry_after(header_val: str | None, default_wait: float) -> float:
    if not header_val:
        return default_wait
    try:
        return float(header_val)
    except ValueError:
        try:
            dt = parsedate_to_datetime(header_val)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return max(0.0, (dt - datetime.now(timezone.utc)).total_seconds())
        except Exception:
            return default_wait


def _is_hard_quota_error(resp: requests.Response) -> bool:
    if resp.status_code != 429:
        return False
    body = (resp.text or "").lower()
    return any(marker in body for marker in ("tokens per day", "insufficient_quota", "billing", "exceeded your current quota"))


def call_chat_completion(
    base_url: str,
    api_key: str,
    model: str,
    messages: list[dict[str, Any]],
    temperature: float = 0.25,
    max_tokens: int = 4096,
    max_rate_retries: int = 3,
) -> str:
    """Calls an OpenAI-compatible chat endpoint with Retry-After, hard-quota bailout, and transport retries."""
    fallback_delays = (10.0, 25.0, 60.0)
    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {"model": model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}

    for attempt in range(max_rate_retries + 1):
        try:
            resp = requests.post(url, headers=headers, json=payload, timeout=90)
        except requests.RequestException as exc:
            if attempt < max_rate_retries:
                wait_s = fallback_delays[min(attempt, len(fallback_delays) - 1)] + random.uniform(0.5, 2.5)
                log.warning("Transport error from LLM (%s): %s; retrying in %.1fs (%d/%d)",
                            model, exc, wait_s, attempt + 1, max_rate_retries)
                time.sleep(wait_s)
                continue
            raise

        # Wait out transient 429/5xx rate-limit windows instead of burning job attempt_count retries.
        if resp.status_code in (429, 500, 502, 503, 504, 529) and attempt < max_rate_retries:
            if _is_hard_quota_error(resp):
                resp.raise_for_status()
            default_wait = fallback_delays[min(attempt, len(fallback_delays) - 1)]
            base_wait = _parse_retry_after(resp.headers.get("Retry-After"), default_wait)
            # Add small jitter without inflating valid sub-second Retry-After resets.
            wait_s = max(0.0, min(90.0, base_wait)) + random.uniform(0.5, 2.5)
            log.warning("HTTP %d from LLM (%s); backing off %.1fs (retry %d/%d)",
                        resp.status_code, model, wait_s, attempt + 1, max_rate_retries)
            time.sleep(wait_s)
            continue

        resp.raise_for_status()
        choice = resp.json()["choices"][0]
        if choice.get("finish_reason") == "length":
            raise ValueError("LLM output truncated at max_tokens (reduce path detail and retry)")
        return choice["message"]["content"]

    raise RuntimeError(f"Exhausted {max_rate_retries} rate-limit retries for {model}")


def generate_svg(
    job: SvgJob,
    llm_base_url: str,
    llm_api_key: str,
    gen_model: str,
    previous_svg: str | None = None,
    repair_issues: list[str] | None = None,
) -> str:
    """Stage 1 (Pluggable): Generates or repairs an SVG matching the SvgSanitizer contract."""
    user_msg = (
        f"Topic Key: {job.canonical_key}\n"
        f"Visual Intent: {job.prompt_description}\n"
        f"Required data-anchor keys: {json.dumps(job.requested_anchors)}\n"
    )
    if previous_svg and repair_issues:
        user_msg += (
            "\nPREVIOUS SVG FAILED VERIFICATION. Fix ONLY these issues while preserving valid parts:\n- "
            + "\n- ".join(repair_issues)
            + f"\n\nPrevious SVG:\n{previous_svg}"
        )
    raw = call_chat_completion(
        llm_base_url,
        llm_api_key,
        gen_model,
        [{"role": "system", "content": SVG_SYSTEM_PROMPT}, {"role": "user", "content": user_msg}],
        temperature=0.2,
        max_tokens=8192,
    )
    return extract_svg_block(raw)


def critique_svg_visual(
    clean_png: Path,
    annotated_png: Path,
    job: SvgJob,
    vlm_base_url: str,
    vlm_api_key: str,
    judge_model: str,
) -> dict[str, Any]:
    """Stage 3: Sends rendered PNGs (never raw SVG) to a vision judge for visual QA."""
    def b64(p: Path) -> str:
        return base64.b64encode(p.read_bytes()).decode("ascii")

    prompt = (
        f"Evaluate these two renders of '{job.canonical_key}'.\n"
        f"Intent: {job.prompt_description}\n"
        f"Expected anchors (red dots in image 2): {job.requested_anchors}\n"
        "Check: (1) recognizable technical accuracy, (2) clean connections without overlaps/dangling wires, "
        "(3) every red anchor dot sits on the right part, (4) zero stray text/clutter.\n"
        'Return ONLY JSON: {"pass": bool, "score": 1-5, "issues": [str], "repair_instructions": [str]}'
    )
    content = [
        {"type": "text", "text": prompt},
        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64(clean_png)}"}},
        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64(annotated_png)}"}},
    ]
    raw = call_chat_completion(
        vlm_base_url, vlm_api_key, judge_model,
        [{"role": "user", "content": content}],
        temperature=0.1, max_tokens=600,
    )
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.IGNORECASE | re.MULTILINE)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1 or end <= start:
        return {"pass": False, "score": 1, "issues": ["Judge returned non-JSON response"], "repair_instructions": []}
    return json.loads(cleaned[start : end + 1])


def process_job(
    job: SvgJob,
    out_dir: Path,
    llm_base_url: str,
    llm_api_key: str,
    gen_model: str,
    judge_model: str | None,
    vlm_base_url: str,
    vlm_api_key: str,
    max_attempts: int = 3,
    renderer: PlaywrightRenderer | None = None,
) -> bool:
    """Runs the 4-stage loop (Generate -> Verify & Extract -> Visual Critique/Repair)."""
    prev_svg: str | None = None
    issues: list[str] | None = None

    for attempt in range(1, max_attempts + 1):
        job.attempt = attempt
        log.info("[%s] Attempt %d/%d", job.canonical_key, attempt, max_attempts)
        try:
            svg_text = generate_svg(job, llm_base_url, llm_api_key, gen_model, prev_svg, issues)
        except Exception as exc:
            issues = [f"Generation error: {exc}"]
            continue

        anchors, geo_errors, clean_png, annotated_png = verify_and_extract_playwright(
            svg_text, job.requested_anchors, out_dir, job.canonical_key, renderer=renderer
        )
        if geo_errors:
            log.warning("[%s] Stage 2 rejected: %s", job.canonical_key, geo_errors)
            prev_svg, issues = svg_text, geo_errors
            continue

        if judge_model and clean_png and annotated_png:
            verdict = critique_svg_visual(clean_png, annotated_png, job, vlm_base_url, vlm_api_key, judge_model)
            score = int(verdict.get("score", 0))
            passed = bool(verdict.get("pass", False)) and score >= 4
            if not passed:
                repair = verdict.get("issues", []) + verdict.get("repair_instructions", [])
                log.warning("[%s] Stage 3 judge rejected (score=%s): %s", job.canonical_key, score, repair)
                prev_svg, issues = svg_text, repair or ["Visual critique failed"]
                continue

        job.svg_text = svg_text
        job.anchors = anchors
        return True

    job.error = "; ".join(issues or ["Exhausted attempts"])
    return False


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="BuildStackLab 4-Stage LLM SVG Asset Worker")
    p.add_argument("--mode", choices=("queue", "seed"), required=True)
    p.add_argument("--backend-url", default=os.getenv("BACKEND_BASE_URL", os.getenv("BACKEND_URL", "http://localhost:8081")))
    p.add_argument("--worker-key", default=os.getenv("APP_TEACHING_BOARD_ASSET_WORKER_KEY", ""))
    p.add_argument("--worker-id", default=os.getenv("WORKER_ID", f"svg-worker-{socket.gethostname()}"))
    p.add_argument("--llm-base-url", default=os.getenv("GROQ_API_BASE_URL", "https://api.groq.com/openai/v1"))
    p.add_argument("--llm-api-key", default=os.getenv("SVG_WORKER_API_KEY", os.getenv("GROQ_API_KEY", "")))
    p.add_argument("--gen-model", default=os.getenv("SVG_GEN_MODEL", "openai/gpt-oss-120b"))
    p.add_argument("--judge-model", default=os.getenv("SVG_JUDGE_MODEL", ""))
    p.add_argument("--vlm-base-url", default=os.getenv("VLM_API_BASE_URL", ""))
    p.add_argument("--vlm-api-key", default=os.getenv("VLM_API_KEY", ""))
    p.add_argument("--seed-file", type=Path, help="JSONL seed spec path for --mode seed")
    p.add_argument("--out-dir", type=Path, default=Path("./svg-out"))
    p.add_argument("--register", action="store_true", help="Also upload --mode seed outputs to backend")
    p.add_argument("--limit", type=int, default=20)
    p.add_argument("--lease-seconds", type=int, default=int(os.getenv("LEASE_SECONDS", "600")))
    p.add_argument("--daemon", action="store_true", help="Poll queue continuously until SIGTERM/SIGINT")
    p.add_argument("--poll-interval", type=float, default=float(os.getenv("POLL_INTERVAL_SECONDS", "10")))
    p.add_argument("--max-poll-interval", type=float, default=float(os.getenv("MAX_POLL_INTERVAL_SECONDS", "30")))
    p.add_argument("--max-jobs-per-hour", type=int, default=int(os.getenv("MAX_JOBS_PER_HOUR", "25")))
    p.add_argument("--max-consecutive-429", type=int, default=int(os.getenv("MAX_CONSECUTIVE_429_BAILOUT", "5")))
    return p.parse_args()


def _run_jobs(
    jobs: list[SvgJob],
    args: argparse.Namespace,
    client: TeachingBoardSvgClient | None,
    renderer: PlaywrightRenderer,
    judge_model: str | None,
    vlm_base: str,
    vlm_key: str,
    hourly_timestamps: deque[float],
    stop_event: threading.Event,
) -> tuple[int, int]:
    """Processes a batch of jobs; returns (processed_count, consecutive_429_count)."""
    processed = 0
    consecutive_429 = 0
    for job in jobs:
        if stop_event.is_set():
            break
        if args.max_jobs_per_hour > 0:
            now = time.monotonic()
            while hourly_timestamps and (now - hourly_timestamps[0]) >= 3600.0:
                hourly_timestamps.popleft()
            if len(hourly_timestamps) >= args.max_jobs_per_hour:
                log.warning("Hourly job cap (%d) reached; pausing queue drain", args.max_jobs_per_hour)
                break

        ok = process_job(
            job, args.out_dir, args.llm_base_url, args.llm_api_key,
            args.gen_model, judge_model, vlm_base, vlm_key, renderer=renderer,
        )
        processed += 1
        hourly_timestamps.append(time.monotonic())

        if not ok:
            log.error("[%s] Failed: %s", job.canonical_key, job.error)
            if "429" in (job.error or ""):
                consecutive_429 += 1
            else:
                consecutive_429 = 0
            if client and args.mode == "queue":
                client.fail(job.canonical_key, job.error or "svg_generation_failed")
            if consecutive_429 >= args.max_consecutive_429:
                log.error("Hit %d consecutive 429 failures; cooling down", consecutive_429)
                break
            continue

        consecutive_429 = 0
        assert job.svg_text is not None
        (args.out_dir / f"{job.canonical_key}.svg").write_text(job.svg_text, encoding="utf-8")
        (args.out_dir / f"{job.canonical_key}.json").write_text(
            json.dumps({"canonicalKey": job.canonical_key, "domainTag": job.domain_tag, "anchors": job.anchors}, indent=2),
            encoding="utf-8",
        )
        log.info("[%s] Saved SVG + %d anchors locally", job.canonical_key, len(job.anchors))
        if client:
            res = client.register(job)
            log.info("[%s] Registered -> %s", job.canonical_key, res.get("cdnUrl"))
    return processed, consecutive_429


def main() -> int:
    args = parse_args()
    if not args.llm_api_key:
        log.error("Missing --llm-api-key or SVG_WORKER_API_KEY / GROQ_API_KEY")
        return 2

    vlm_base = args.vlm_base_url or args.llm_base_url
    vlm_key = args.vlm_api_key or args.llm_api_key
    judge_model = args.judge_model.strip() or None
    args.out_dir.mkdir(parents=True, exist_ok=True)

    client: TeachingBoardSvgClient | None = None
    if args.mode == "queue" or args.register:
        if not args.worker_key:
            log.error("Missing --worker-key or APP_TEACHING_BOARD_ASSET_WORKER_KEY")
            return 2
        client = TeachingBoardSvgClient(args.backend_url, args.worker_key)

    stop_event = threading.Event()

    def _handle_signal(signum: int, _frame: Any) -> None:
        log.info("Received signal %d; finishing active work and shutting down", signum)
        stop_event.set()

    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    renderer = PlaywrightRenderer()
    hourly_timestamps: deque[float] = deque()

    try:
        if args.mode == "seed":
            if not args.seed_file or not args.seed_file.is_file():
                log.error("--seed-file is required in seed mode")
                return 2
            jobs = []
            for line in args.seed_file.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                row = json.loads(line)
                jobs.append(SvgJob(
                    canonical_key=row["canonicalKey"],
                    prompt_description=row["promptDescription"],
                    requested_anchors=row.get("requestedAnchors", []),
                    domain_tag=row.get("domainTag", "general"),
                ))
            _run_jobs(jobs, args, client, renderer, judge_model, vlm_base, vlm_key, hourly_timestamps, stop_event)
            return 0

        assert client is not None
        if not args.daemon:
            jobs = client.claim_svg(args.worker_id, args.limit, args.lease_seconds)
            log.info("Claimed %d SVG backfill jobs", len(jobs))
            _run_jobs(jobs, args, client, renderer, judge_model, vlm_base, vlm_key, hourly_timestamps, stop_event)
            return 0

        base_wait = max(2.0, args.poll_interval)
        max_wait = max(base_wait, args.max_poll_interval)
        current_wait = base_wait
        log.info("Starting SVG daemon worker=%s poll=%.1fs..%.1fs", args.worker_id, base_wait, max_wait)

        while not stop_event.is_set():
            if args.max_jobs_per_hour > 0:
                now = time.monotonic()
                while hourly_timestamps and (now - hourly_timestamps[0]) >= 3600.0:
                    hourly_timestamps.popleft()
                if len(hourly_timestamps) >= args.max_jobs_per_hour:
                    wait_s = min(60.0, max(5.0, 3600.0 - (now - hourly_timestamps[0])))
                    log.info("Hourly job cap (%d) reached; waiting %.0fs before claiming", args.max_jobs_per_hour, wait_s)
                    renderer.close_if_idle()
                    stop_event.wait(wait_s)
                    continue

            try:
                claim_limit = args.limit
                if args.max_jobs_per_hour > 0:
                    claim_limit = max(1, min(args.limit, args.max_jobs_per_hour - len(hourly_timestamps)))
                jobs = client.claim_svg(args.worker_id, claim_limit, args.lease_seconds)
            except Exception as exc:
                log.warning("Queue claim failed (%s); retrying in %.1fs", exc, current_wait)
                stop_event.wait(current_wait)
                current_wait = min(max_wait, current_wait * 1.5)
                continue

            if not jobs:
                renderer.close_if_idle()
                stop_event.wait(current_wait)
                current_wait = min(max_wait, current_wait * 1.5)
                continue

            log.info("Claimed %d SVG backfill jobs", len(jobs))
            _, consecutive_429 = _run_jobs(
                jobs, args, client, renderer, judge_model, vlm_base, vlm_key, hourly_timestamps, stop_event
            )
            if consecutive_429 >= args.max_consecutive_429:
                log.warning("Cooling down 300s after %d consecutive 429 errors", consecutive_429)
                stop_event.wait(300.0)
            current_wait = base_wait
    finally:
        renderer.close()

    return 0


if __name__ == "__main__":
    sys.exit(main())
