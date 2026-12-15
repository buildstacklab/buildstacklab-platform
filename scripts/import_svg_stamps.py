#!/usr/bin/env python3
"""
Offline SVG Stamp Importer for BuildStackLab (`cached_svg_icons`).
Normalizes, license-gates, and imports clean vector stamps from Bioicons and NIH BioArt
into `cached_svg_icons` via `/api/internal/asset-worker/stamps/import`.

Zero runtime latency impact: all CSS inlining, sanitization, and classification happen here offline.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import logging
import os
import re
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s", datefmt="%H:%M:%S")
log = logging.getLogger("import_svg_stamps")

MAX_RAW_BYTES = 256 * 1024
MAX_CLEAN_BYTES = 65_536
MAX_PRIMITIVES = 300
STROKE_OPS_THRESHOLD = 18

TIER1_LICENSES = {"CC0", "CC-0", "CC0-1.0", "PUBLIC DOMAIN", "PD", "MIT", "ISC", "BSD", "BSD-2-CLAUSE", "BSD-3-CLAUSE"}
TIER2_LICENSES = {"CC-BY", "CC BY", "CC-BY-3.0", "CC-BY-4.0", "CC BY 3.0", "CC BY 4.0"}

ALLOWED_TAGS = {
    "svg", "g", "path", "rect", "circle", "ellipse", "line",
    "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop",
}
PRIMITIVE_TAGS = {"path", "rect", "circle", "ellipse", "line", "polyline", "polygon"}
FORBIDDEN_TAGS = {"script", "foreignobject", "image", "text", "tspan", "use"}
ALLOWED_ATTRS = {
    "id", "viewbox", "width", "height", "xmlns",
    "d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "points",
    "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-linecap",
    "stroke-linejoin", "stroke-dasharray", "stroke-opacity", "opacity", "transform",
    "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform",
}
CSS_RULE_RE = re.compile(r"([^{}]+)\{([^}]*)\}")
COLOR_RE = re.compile(r"#[0-9a-fA-F]{3,8}|rgb\([^)]+\)")


def normalize_license(raw: str) -> str:
    val = (raw or "").strip().upper().replace("_", "-")
    if val in {"CC0", "CC-0", "CC0 1.0", "CC0-1.0"}:
        return "CC0-1.0"
    if "PUBLIC" in val and "DOMAIN" in val:
        return "Public Domain"
    if val in {"MIT", "ISC", "BSD"}:
        return val
    if "BY-SA" in val or "NC" in val:
        return "REJECTED"
    if "CC-BY" in val or "CC BY" in val:
        return "CC-BY-4.0"
    return val or "UNKNOWN"


def is_license_allowed(spdx: str, allow_cc_by: bool) -> bool:
    upper = spdx.upper()
    if upper in TIER1_LICENSES:
        return True
    if allow_cc_by and upper in TIER2_LICENSES:
        return True
    return False


def _strip_ns(tag: str) -> str:
    return tag.split("}", 1)[-1].lower() if "}" in tag else tag.lower()


def _parse_css_classes(root: ET.Element) -> dict[str, dict[str, str]]:
    classes: dict[str, dict[str, str]] = {}
    for el in root.iter():
        if _strip_ns(el.tag) == "style" and el.text:
            for selector_group, body in CSS_RULE_RE.findall(el.text):
                props: dict[str, str] = {}
                for decl in body.split(";"):
                    if ":" in decl:
                        k, v = decl.split(":", 1)
                        k, v = k.strip().lower(), v.strip()
                        if k in ALLOWED_ATTRS and v:
                            props[k] = v
                if not props:
                    continue
                for sel in selector_group.split(","):
                    sel = sel.strip()
                    if sel.startswith("."):
                        cls_name = sel[1:].split(":", 1)[0].strip()
                        if cls_name:
                            classes.setdefault(cls_name, {}).update(props)
    return classes


def _is_full_white_bg(el: ET.Element, vb_w: float, vb_h: float) -> bool:
    if _strip_ns(el.tag) != "rect":
        return False
    fill = (el.attrib.get("fill") or "").strip().lower()
    if fill not in {"#fff", "#ffffff", "white"}:
        return False
    try:
        w = float(str(el.attrib.get("width", "0")).rstrip("%px"))
        h = float(str(el.attrib.get("height", "0")).rstrip("%px"))
        return (w >= vb_w * 0.9 and h >= vb_h * 0.9) or ("100%" in str(el.attrib.get("width", "")))
    except ValueError:
        return False


def sanitize_and_classify_svg(
    raw_svg: str, rejections: Counter[str] | None = None
) -> tuple[str, str, str, int] | None:
    """Validates, inlines CSS classes, strips unsafe tags, and returns (clean_svg, render_mode, color_mode, prim_count)."""
    def _reject(reason: str) -> None:
        if rejections is not None:
            rejections[reason] += 1

    if not raw_svg or len(raw_svg.encode("utf-8")) > MAX_RAW_BYTES:
        _reject("raw_too_large")
        return None
    try:
        ET.register_namespace("", "http://www.w3.org/2000/svg")
        root = ET.fromstring(raw_svg)
    except ET.ParseError:
        _reject("parse_error")
        return None
    if _strip_ns(root.tag) != "svg":
        _reject("not_svg")
        return None

    css_classes = _parse_css_classes(root)
    vb = root.attrib.get("viewBox") or root.attrib.get("viewbox") or ""
    vb_parts = [p for p in vb.replace(",", " ").split() if p]
    vb_w = float(vb_parts[2]) if len(vb_parts) == 4 else 100.0
    vb_h = float(vb_parts[3]) if len(vb_parts) == 4 else 100.0

    # Check forbidden constructs first
    for el in root.iter():
        tag = _strip_ns(el.tag)
        if tag in FORBIDDEN_TAGS:
            _reject(f"forbidden_{tag}")
            return None

    def clean_node(el: ET.Element) -> ET.Element | None:
        tag = _strip_ns(el.tag)
        if tag in {"style", "metadata", "title", "desc", "namedview"} or tag not in ALLOWED_TAGS:
            return None
        if _is_full_white_bg(el, vb_w, vb_h):
            return None

        new_el = ET.Element(tag)
        # Precedence: .class < explicit presentation attr < inline style=""
        merged_attrs: dict[str, str] = {}
        cls_attr = el.attrib.get("class") or ""
        for c in cls_attr.split():
            merged_attrs.update(css_classes.get(c, {}))
        for k, v in el.attrib.items():
            kl = _strip_ns(k)
            if kl in ALLOWED_ATTRS and not str(v).lower().startswith("javascript:"):
                merged_attrs[kl] = v
        style_attr = el.attrib.get("style") or ""
        for decl in style_attr.split(";"):
            if ":" in decl:
                k, v = decl.split(":", 1)
                k, v = k.strip().lower(), v.strip()
                if k in ALLOWED_ATTRS and v:
                    merged_attrs[k] = v

        for k, v in merged_attrs.items():
            if k == "viewbox":
                new_el.set("viewBox", v)
            else:
                new_el.set(k, v)

        for child in list(el):
            cleaned_child = clean_node(child)
            if cleaned_child is not None:
                new_el.append(cleaned_child)
        return new_el

    cleaned_root = clean_node(root)
    if cleaned_root is None:
        _reject("empty_after_clean")
        return None
    if "viewBox" not in cleaned_root.attrib:
        w_attr = str(cleaned_root.attrib.get("width", "100")).rstrip("px")
        h_attr = str(cleaned_root.attrib.get("height", "100")).rstrip("px")
        cleaned_root.set("viewBox", f"0 0 {w_attr} {h_attr}")
        vb_w = float(w_attr) if w_attr.replace(".", "", 1).isdigit() else 100.0
        vb_h = float(h_attr) if h_attr.replace(".", "", 1).isdigit() else 100.0
    # Stamp explicit numeric width/height matching viewBox so Firefox/Safari ctx.drawImage() never fails.
    cleaned_root.set("width", f"{vb_w:g}")
    cleaned_root.set("height", f"{vb_h:g}")

    prim_count = 0
    colors: set[str] = set()
    for el in cleaned_root.iter():
        if el.tag in PRIMITIVE_TAGS:
            prim_count += 1
        for attr in ("fill", "stroke"):
            val = (el.attrib.get(attr) or "").strip().lower()
            if val == "currentcolor":
                colors.add("#111111")
            elif val and val not in {"none", "transparent", "#fff", "#ffffff", "white"}:
                if COLOR_RE.fullmatch(val) or val.isalpha():
                    colors.add(val)

    if prim_count == 0:
        _reject("zero_primitives")
        return None
    if prim_count > MAX_PRIMITIVES:
        _reject("too_many_primitives")
        return None

    clean_xml = ET.tostring(cleaned_root, encoding="unicode")
    if len(clean_xml.encode("utf-8")) > MAX_CLEAN_BYTES:
        _reject("clean_too_large")
        return None

    color_mode = "MULTICOLOR" if len(colors) > 1 else "MONOCHROME"
    render_mode = "STROKE_OPS" if (prim_count <= STROKE_OPS_THRESHOLD and color_mode == "MONOCHROME") else "SPRITE_SVG"
    return clean_xml, render_mode, color_mode, prim_count


BIOICONS_RAW_BASE = "https://raw.githubusercontent.com/duerrsimon/bioicons/main/static/icons"


def _build_bioicons_stamp(item: dict[str, Any], raw_svg: str, rejections: Counter[str]) -> dict[str, Any] | None:
    spdx = normalize_license(str(item.get("license", "")))
    parsed = sanitize_and_classify_svg(raw_svg, rejections)
    if not parsed:
        return None
    clean_xml, render_mode, color_mode, _ = parsed
    name = str(item.get("name", "")).strip().lower().replace("_", " ").replace("-", " ")
    cat = str(item.get("category", "")).strip().lower().replace("_", " ")
    keywords = " ".join(sorted({w for w in f"{name} {cat}".split() if len(w) > 1}))
    query_key = hashlib.sha256(name.encode("utf-8")).hexdigest()[:32]
    return {
        "queryKey": query_key,
        "normalizedQuery": name[:255],
        "svgXml": clean_xml,
        "sourceProvider": "bioicons",
        "renderMode": render_mode,
        "colorMode": color_mode,
        "licenseSpdx": spdx,
        "attributionJson": json.dumps({"author": item.get("author", ""), "category": cat, "provider": "bioicons"}),
        "keywordsText": keywords,
    }


def load_bioicons(repo_dir: Path | None, allow_cc_by: bool, rejections: Counter[str]) -> list[dict[str, Any]]:
    if repo_dir is not None:
        icons_json = repo_dir / "static" / "icons" / "icons.json"
        if not icons_json.is_file():
            raise FileNotFoundError(f"Bioicons icons.json not found at {icons_json}")
        rows = json.loads(icons_json.read_text(encoding="utf-8"))
    else:
        log.info("Fetching Bioicons index from %s/icons.json...", BIOICONS_RAW_BASE)
        resp = requests.get(f"{BIOICONS_RAW_BASE}/icons.json", timeout=30)
        resp.raise_for_status()
        rows = resp.json()

    eligible: list[dict[str, Any]] = []
    for item in rows:
        spdx = normalize_license(str(item.get("license", "")))
        if not is_license_allowed(spdx, allow_cc_by):
            rejections["license"] += 1
            continue
        eligible.append(item)

    log.info("Found %d license-eligible Bioicons entries (out of %d total)", len(eligible), len(rows))
    stamps: list[dict[str, Any]] = []
    if repo_dir is not None:
        for item in eligible:
            svg_path = repo_dir / "static" / "icons" / str(item.get("license", "")) / str(item.get("category", "")) / str(item.get("author", "")) / f"{item.get('name', '')}.svg"
            if not svg_path.is_file():
                rejections["missing_file"] += 1
                continue
            stamp = _build_bioicons_stamp(item, svg_path.read_text(encoding="utf-8", errors="ignore"), rejections)
            if stamp:
                stamps.append(stamp)
        return stamps

    session = requests.Session()

    def _fetch_one(item: dict[str, Any]) -> tuple[dict[str, Any], str | None]:
        rel = "/".join(quote(str(item.get(k, "")), safe="") for k in ("license", "category", "author"))
        url = f"{BIOICONS_RAW_BASE}/{rel}/{quote(str(item.get('name', '')), safe='')}.svg"
        try:
            r = session.get(url, timeout=15)
            return item, (r.text if r.status_code == 200 else None)
        except Exception:
            return item, None

    with ThreadPoolExecutor(max_workers=16) as pool:
        for item, raw_svg in pool.map(_fetch_one, eligible):
            if not raw_svg:
                rejections["missing_file"] += 1
                continue
            stamp = _build_bioicons_stamp(item, raw_svg, rejections)
            if stamp:
                stamps.append(stamp)
    return stamps


def load_nih_bioart(source_dir: Path, allow_cc_by: bool, rejections: Counter[str]) -> list[dict[str, Any]]:
    """Loads NIH BioArt SVGs from a local directory containing metadata JSON or *.svg files."""
    manifest_path = source_dir / "manifest.json"
    entries: list[dict[str, Any]] = []
    if manifest_path.is_file():
        entries = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        for svg_file in sorted(source_dir.rglob("*.svg")):
            entries.append({"file": str(svg_file.relative_to(source_dir)), "name": svg_file.stem, "license": "Public Domain"})

    stamps: list[dict[str, Any]] = []
    for item in entries:
        spdx = normalize_license(str(item.get("license", "Public Domain")))
        if not is_license_allowed(spdx, allow_cc_by):
            rejections["license"] += 1
            continue
        svg_path = source_dir / str(item["file"])
        if not svg_path.is_file():
            rejections["missing_file"] += 1
            continue
        parsed = sanitize_and_classify_svg(svg_path.read_text(encoding="utf-8", errors="ignore"), rejections)
        if not parsed:
            continue
        clean_xml, render_mode, color_mode, _ = parsed
        name = str(item.get("name", svg_path.stem)).strip().lower().replace("_", " ").replace("-", " ")
        tags = " ".join(str(t).lower() for t in item.get("keywords", []))
        keywords = " ".join(sorted({w for w in f"{name} {tags}".split() if len(w) > 1}))
        query_key = hashlib.sha256(name.encode("utf-8")).hexdigest()[:32]
        stamps.append({
            "queryKey": query_key,
            "normalizedQuery": name[:255],
            "svgXml": clean_xml,
            "sourceProvider": "nih_bioart",
            "renderMode": render_mode,
            "colorMode": color_mode,
            "licenseSpdx": spdx,
            "attributionJson": json.dumps({"provider": "nih_bioart", "title": item.get("name", svg_path.stem)}),
            "keywordsText": keywords,
        })
    return stamps


def _make_stamp(
    name: str,
    tags_text: str,
    raw_svg: str,
    provider: str,
    spdx: str,
    attribution: dict[str, Any],
    rejections: Counter[str],
    max_prims: int = MAX_PRIMITIVES,
) -> dict[str, Any] | None:
    parsed = sanitize_and_classify_svg(raw_svg, rejections)
    if not parsed:
        return None
    clean_xml, render_mode, color_mode, prim_count = parsed
    if prim_count > max_prims:
        rejections["too_many_primitives"] += 1
        return None
    clean_name = name.strip().lower().replace("_", " ").replace("-", " ")
    if not clean_name:
        return None
    keywords = " ".join(sorted({w for w in f"{clean_name} {tags_text.lower()}".split() if len(w) > 1}))
    query_key = hashlib.sha256(clean_name.encode("utf-8")).hexdigest()[:32]
    return {
        "queryKey": query_key,
        "normalizedQuery": clean_name[:255],
        "svgXml": clean_xml,
        "sourceProvider": provider,
        "renderMode": render_mode,
        "colorMode": color_mode,
        "licenseSpdx": spdx,
        "attributionJson": json.dumps(attribution),
        "keywordsText": keywords,
    }


STEM_ALLOW_KEYWORDS = {
    "physics", "chemistry", "biology", "science", "math", "geometry", "electronics", "circuit",
    "atom", "molecule", "electron", "proton", "neutron", "ion", "resistor", "capacitor", "inductor",
    "diode", "transistor", "mosfet", "battery", "magnet", "prism", "lens", "mirror", "pulley",
    "gear", "lever", "pendulum", "spring", "beaker", "flask", "pipette", "microscope", "telescope",
    "thermometer", "balance", "scale", "globe", "planet", "orbit", "cell", "dna", "rna", "neuron",
    "heart", "lung", "brain", "enzyme", "antibody", "virus", "bacteria", "engine", "turbine",
    "pump", "valve", "rocket", "wave", "triangle", "cone", "sphere", "cylinder", "compass", "ruler",
}
NOISE_DENY_KEYWORDS = {
    "logo", "brand", "trademark", "heraldry", "coat of arms", "flag", "cartoon", "holiday",
    "christmas", "halloween", "easter", "birthday", "banner", "meme", "emoji", "sticker",
    "avatar", "social", "facebook", "twitter", "github", "google", "apple", "microsoft", "badge",
}


def _is_stem_clean(text: str) -> bool:
    tokens = set(re.findall(r"[a-z0-9]+", (text or "").lower()))
    if any(bad in (text or "").lower() for bad in NOISE_DENY_KEYWORDS):
        return False
    return bool(tokens & STEM_ALLOW_KEYWORDS)


def _suspected_outlined_text(raw_svg: str) -> bool:
    """Rejects diagrams with dozens of tiny uniform paths (typical of text converted to outlines)."""
    paths = re.findall(r"<path\b[^>]*\bd=[\"']([^\"']+)[\"']", raw_svg, flags=re.IGNORECASE)
    if len(paths) < 80:
        return False
    tiny = sum(1 for d in paths if len(d) < 45)
    return (tiny / len(paths)) >= 0.6


def _iter_hf_rows(dataset: str, max_scan: int = 3000) -> list[dict[str, Any]]:
    """Streams rows from Hugging Face Datasets Server without requiring pyarrow/datasets locally."""
    rows: list[dict[str, Any]] = []
    offset = 0
    while offset < max_scan:
        url = f"https://datasets-server.huggingface.co/rows?dataset={quote(dataset, safe='')}&config=default&split=train&offset={offset}&length=100"
        try:
            r = requests.get(url, timeout=20)
            if r.status_code != 200:
                break
            batch = [item.get("row", {}) for item in r.json().get("rows", [])]
            if not batch:
                break
            rows.extend(batch)
            offset += len(batch)
        except Exception:
            break
    return rows


def load_wikimedia_commons(max_items: int, categories: list[str], rejections: Counter[str]) -> list[dict[str, Any]]:
    """Imports strictly CC0 / Public Domain STEM SVGs via Wikimedia Commons MediaWiki Action API."""
    api = "https://commons.wikimedia.org/w/api.php"
    session = requests.Session()
    session.headers.update({"User-Agent": "BuildStackLab-StampImporter/1.0"})
    stamps: list[dict[str, Any]] = []
    seen_titles: set[str] = set()

    for cat in categories:
        if len(stamps) >= max_items:
            break
        try:
            r = session.get(api, params={
                "action": "query", "list": "categorymembers", "cmtitle": cat,
                "cmnamespace": "6", "cmlimit": "50", "format": "json",
            }, timeout=20)
            members = r.json().get("query", {}).get("categorymembers", [])
        except Exception:
            continue
        titles = [m["title"] for m in members if m.get("title", "").lower().endswith(".svg") and m["title"] not in seen_titles]
        if not titles:
            continue
        seen_titles.update(titles)

        try:
            info_resp = session.get(api, params={
                "action": "query", "titles": "|".join(titles[:50]),
                "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "format": "json",
            }, timeout=20)
            pages = info_resp.json().get("query", {}).get("pages", {}).values()
        except Exception:
            continue

        for page in pages:
            if len(stamps) >= max_items:
                break
            title = str(page.get("title", "")).removeprefix("File:").removesuffix(".svg")
            if any(bad in title.lower() for bad in NOISE_DENY_KEYWORDS):
                rejections["noise_denylist"] += 1
                continue
            ii_list = page.get("imageinfo") or []
            if not ii_list:
                continue
            ii = ii_list[0]
            if ii.get("mime") != "image/svg+xml" or int(ii.get("size") or 0) > MAX_RAW_BYTES:
                rejections["raw_too_large"] += 1
                continue
            meta = ii.get("extmetadata") or {}
            lic_short = str((meta.get("LicenseShortName") or {}).get("value", "")).strip()
            attr_req = str((meta.get("AttributionRequired") or {}).get("value", "true")).strip().lower()
            spdx = normalize_license(lic_short)
            if spdx not in {"CC0-1.0", "Public Domain"} or attr_req != "false":
                rejections["license"] += 1
                continue
            try:
                raw_svg = session.get(ii["url"], timeout=15).text
            except Exception:
                rejections["missing_file"] += 1
                continue
            if _suspected_outlined_text(raw_svg):
                rejections["outlined_text"] += 1
                continue
            stamp = _make_stamp(
                title, cat.replace("Category:", "").replace("_", " "),
                raw_svg, "wikimedia_commons", spdx,
                {"provider": "wikimedia_commons", "url": ii.get("descriptionurl", ii.get("url", ""))},
                rejections,
            )
            if stamp:
                stamps.append(stamp)
    return stamps


def load_openclipart(source_dir: Path | None, max_items: int, rejections: Counter[str]) -> list[dict[str, Any]]:
    """Imports CC0 STEM/physical-object stamps from Openclipart (local JSONL/dir or nyuuzyou/openclipart)."""
    rows: list[dict[str, Any]] = []
    if source_dir is not None and source_dir.is_file():
        rows = [json.loads(line) for line in source_dir.read_text(encoding="utf-8").splitlines() if line.strip()]
    elif source_dir is not None and source_dir.is_dir():
        for f in sorted(source_dir.rglob("*.svg"))[:max_items * 2]:
            rows.append({"title": f.stem, "tags": f.parent.name, "svg_content": f.read_text(encoding="utf-8", errors="ignore")})
    else:
        log.info("Streaming nyuuzyou/openclipart STEM subset from Hugging Face...")
        rows = _iter_hf_rows("nyuuzyou/openclipart", max_scan=min(600, max(200, max_items * 4)))

    stamps: list[dict[str, Any]] = []
    for row in rows:
        if len(stamps) >= max_items:
            break
        title = str(row.get("title") or row.get("name") or "").strip()
        tags = str(row.get("tags") or row.get("description") or "").strip()
        if not _is_stem_clean(f"{title} {tags}"):
            rejections["non_stem_or_noise"] += 1
            continue
        raw_svg = str(row.get("svg_content") or row.get("svg") or "")
        stamp = _make_stamp(title, tags, raw_svg, "openclipart", "CC0-1.0", {"provider": "openclipart", "title": title}, rejections)
        if stamp:
            stamps.append(stamp)
    return stamps


def load_svg_stack(source_dir: Path | None, max_items: int, rejections: Counter[str]) -> list[dict[str, Any]]:
    """Imports tightly audited STEM subset from starvector/text2svg-stack."""
    rows: list[dict[str, Any]] = []
    if source_dir is not None and source_dir.is_file():
        rows = [json.loads(line) for line in source_dir.read_text(encoding="utf-8").splitlines() if line.strip()]
    else:
        log.info("Streaming starvector/text2svg-stack STEM subset from Hugging Face...")
        rows = _iter_hf_rows("starvector/text2svg-stack", max_scan=min(600, max(200, max_items * 4)))

    stamps: list[dict[str, Any]] = []
    for row in rows:
        if len(stamps) >= max_items:
            break
        caption = str(row.get("caption_cogvlm") or row.get("caption_blip2") or row.get("caption") or row.get("text") or "").strip()
        raw_svg = str(row.get("Svg") or row.get("svg") or row.get("svg_content") or "")
        if not caption or not _is_stem_clean(caption):
            rejections["non_stem_or_noise"] += 1
            continue
        if 'role="img"' in raw_svg and 'viewBox="0 0 24 24"' in raw_svg:
            rejections["brand_icon_duplicate"] += 1
            continue
        stamp = _make_stamp(
            caption[:80], caption, raw_svg, "svg_stack", "MIT",
            {"provider": "svg_stack", "dataset": "starvector/text2svg-stack"},
            rejections, max_prims=150,
        )
        if stamp:
            stamps.append(stamp)
    return stamps


def main() -> int:
    p = argparse.ArgumentParser(description="Import curated open-source SVG stamps into BuildStackLab")
    p.add_argument("--source", choices=("bioicons", "nih_bioart", "wikimedia_commons", "openclipart", "svg_stack"), required=True)
    p.add_argument("--source-dir", type=Path, help="Local directory or JSONL file")
    p.add_argument("--backend-url", default=os.getenv("BACKEND_BASE_URL", "http://localhost:8081"))
    p.add_argument("--worker-key", default=os.getenv("APP_TEACHING_BOARD_ASSET_WORKER_KEY", ""))
    p.add_argument("--allow-cc-by", action="store_true", help="Also allow CC-BY 3.0/4.0 (default: Tier 1 CC0/MIT/PD only)")
    p.add_argument("--max-items", type=int, default=1500, help="Row cap for wikimedia_commons/openclipart/svg_stack")
    p.add_argument("--wiki-category", action="append", help="Override Wikimedia Commons Category:... to scan")
    p.add_argument("--batch-size", type=int, default=100)
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args()

    src_dir = args.source_dir
    if args.source == "nih_bioart" and src_dir is None:
        log.error("--source-dir is required for nih_bioart")
        return 2

    rejections: Counter[str] = Counter()
    if args.source == "bioicons":
        stamps = load_bioicons(src_dir, args.allow_cc_by, rejections)
    elif args.source == "nih_bioart":
        assert src_dir is not None
        stamps = load_nih_bioart(src_dir, args.allow_cc_by, rejections)
    elif args.source == "wikimedia_commons":
        cats = args.wiki_category or [
            "Category:Life_science_images_from_DBCLS",
            "Category:SVG_biology_icons",
            "Category:SVG_chemistry_icons",
            "Category:Electronic_circuit_symbols",
        ]
        stamps = load_wikimedia_commons(args.max_items, cats, rejections)
    elif args.source == "openclipart":
        stamps = load_openclipart(src_dir, args.max_items, rejections)
    else:
        stamps = load_svg_stack(src_dir, args.max_items, rejections)
    log.info("Prepared %d license-safe, sanitized %s stamps (rejected=%s)", len(stamps), args.source, dict(rejections))

    if args.dry_run:
        stroke_cnt = sum(1 for s in stamps if s["renderMode"] == "STROKE_OPS")
        sprite_cnt = len(stamps) - stroke_cnt
        log.info("Dry-run summary: STROKE_OPS=%d, SPRITE_SVG=%d", stroke_cnt, sprite_cnt)
        return 0

    if not args.worker_key:
        log.error("Missing --worker-key or APP_TEACHING_BOARD_ASSET_WORKER_KEY")
        return 2

    url = f"{args.backend_url.rstrip('/')}/api/internal/asset-worker/stamps/import"
    headers = {"X-Asset-Worker-Key": args.worker_key}
    imported = 0
    for i in range(0, len(stamps), args.batch_size):
        batch = stamps[i : i + args.batch_size]
        resp = requests.post(url, json=batch, headers=headers, timeout=30)
        resp.raise_for_status()
        imported += int(resp.json().get("imported", len(batch)))
    log.info("Imported %d %s stamps into backend", imported, args.source)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
