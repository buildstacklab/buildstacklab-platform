#!/usr/bin/env python3
"""
Portable GPU batch worker for TeachingBoard Hero Visual Assets.
Works identically in Google Colab / Kaggle notebooks and RunPod / Vast.ai containers.

Modes:
  --mode queue : Claims pending misses from Spring Boot (/backfill-queue/claim)
                 and uploads verified WebP + grounded 0..1000 anchors (/register).
  --mode seed  : Reads a local JSONL file of canonical concepts for bulk seeding.

Seed JSONL line format:
  {"canonicalKey": "heat_pump_loop", "promptDescription": "vapor-compression heat pump cutaway...",
   "requestedAnchors": ["compressor", "condenser", "expansion_valve", "evaporator"], "domainTag": "physics"}
"""

from __future__ import annotations

import argparse
import gc
import io
import json
import logging
import os
import re
import socket
import sys
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import quote

import numpy as np
import requests
import torch
from PIL import Image
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("hero_asset_worker")

STYLE_SUFFIX = (
    "minimalist editorial technical cutaway illustration, clean dark charcoal ink outlines, "
    "soft muted pastel watercolor fills, flat textbook schematic style, centered composition "
    "with generous whitespace margin on a pure solid white #FFFFFF background, "
    "strictly NO text, NO labels, NO letters, NO numbers, NO captions, NO arrows, NO watermarks"
)

ALLOWED_DOMAINS = {
    "physics", "biology", "chemistry", "cs", "engineering",
    "mechanics", "medicine", "math", "economics", "earth", "general",
}


@dataclass
class AssetJob:
    canonical_key: str
    prompt_description: str
    requested_anchors: list[str]
    domain_tag: str = "general"
    image_path: Path | None = None
    webp_bytes: bytes | None = None
    anchors: dict[str, dict[str, float]] = field(default_factory=dict)
    attempt: int = 0
    error: str | None = None


class TeachingBoardClient:
    def __init__(self, base_url: str, worker_key: str, timeout: int = 30) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update({"X-Asset-Worker-Key": worker_key})
        retry = Retry(
            total=3,
            backoff_factor=1.0,
            status_forcelist=(502, 503, 504),
            allowed_methods=("POST",),
        )
        adapter = HTTPAdapter(max_retries=retry)
        self.session.mount("http://", adapter)
        self.session.mount("https://", adapter)

    def claim(self, worker_id: str, limit: int, lease_seconds: int) -> list[AssetJob]:
        url = f"{self.base_url}/api/internal/asset-worker/backfill-queue/claim"
        resp = self.session.post(
            url,
            json={"workerId": worker_id, "limit": limit, "leaseSeconds": lease_seconds},
            timeout=self.timeout,
        )
        resp.raise_for_status()
        items = resp.json()
        jobs: list[AssetJob] = []
        for row in items:
            raw_anchors = row.get("requestedAnchorsJson") or "[]"
            try:
                parsed = json.loads(raw_anchors) if isinstance(raw_anchors, str) else raw_anchors
                anchors = [str(a).strip() for a in parsed if str(a).strip()]
            except Exception:
                anchors = []
            jobs.append(
                AssetJob(
                    canonical_key=row["canonicalKey"],
                    prompt_description=row["promptDescription"],
                    requested_anchors=anchors,
                )
            )
        return jobs

    def fail(self, canonical_key: str, error: str) -> None:
        encoded = quote(canonical_key, safe="")
        url = f"{self.base_url}/api/internal/asset-worker/backfill-queue/{encoded}/fail"
        try:
            resp = self.session.post(url, json={"error": error[:1000]}, timeout=self.timeout)
            resp.raise_for_status()
        except Exception as exc:
            log.warning("Failed to report /fail for %s: %s", canonical_key, exc)

    def register(
        self,
        job: AssetJob,
        source_type: str,
        style_version: str,
        license_code: str = "OWNED",
        attribution_text: str | None = None,
    ) -> dict[str, Any]:
        assert job.webp_bytes is not None
        url = f"{self.base_url}/api/internal/asset-worker/register"
        metadata = {
            "canonicalKey": job.canonical_key,
            "domainTag": job.domain_tag if job.domain_tag in ALLOWED_DOMAINS else "general",
            "sourceType": source_type,
            "styleVersion": style_version,
            "anchors": job.anchors,
            "licenseCode": license_code,
            "attributionText": attribution_text,
            "alreadyClamped": True,
        }
        files = {
            "file": (f"{job.canonical_key}.webp", job.webp_bytes, "image/webp"),
            "metadata": (None, json.dumps(metadata), "application/json"),
        }
        resp = self.session.post(url, files=files, timeout=self.timeout)
        resp.raise_for_status()
        return resp.json() if resp.content else {"status": "ok"}


def pick_dtype_and_offload() -> tuple[torch.dtype, bool, float]:
    if not torch.cuda.is_available():
        return torch.float32, False, 0.0
    vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3)
    bf16_ok = torch.cuda.is_bf16_supported()
    dtype = torch.bfloat16 if bf16_ok else torch.float16
    use_offload = vram_gb < 18.0  # T4 (15 GB) / 16 GB cards stay safe from OOM
    log.info("GPU=%s | VRAM=%.1fGB | dtype=%s | cpu_offload=%s",
             torch.cuda.get_device_name(0), vram_gb, dtype, use_offload)
    return dtype, use_offload, vram_gb


def free_gpu() -> None:
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
        torch.cuda.ipc_collect()


def clamp_white_and_encode_webp(pil_img: Image.Image, threshold: int = 242, quality: int = 85) -> bytes:
    """Snaps near-white background pixels to pure #FFFFFF for borderless multiply/screen blending."""
    rgb = pil_img.convert("RGB")
    arr = np.asarray(rgb, dtype=np.uint8).copy()
    near_white = (arr[..., 0] > threshold) & (arr[..., 1] > threshold) & (arr[..., 2] > threshold)
    arr[near_white] = 255
    cleaned = Image.fromarray(arr, mode="RGB")
    buf = io.BytesIO()
    cleaned.save(buf, format="WEBP", quality=quality, method=6)
    return buf.getvalue()


def build_prompt(job: AssetJob, trigger_word: str | None = None) -> str:
    prefix = f"{trigger_word}, " if trigger_word else ""
    parts_hint = ""
    if job.requested_anchors:
        parts_list = ", ".join(a.replace("_", " ") for a in job.requested_anchors[:6])
        parts_hint = f", clearly depicting distinct components: {parts_list}"
    return f"{prefix}{job.prompt_description.strip()}{parts_hint}, {STYLE_SUFFIX}"


def run_phase_a_generate(
    jobs: list[AssetJob],
    scratch_dir: Path,
    generator_name: str,
    model_id: str | None,
    lora_path: str | None,
    lora_weight: str | None,
    lora_scale: float,
    trigger_word: str | None,
    style_ref_path: str | None,
    width: int,
    height: int,
    seed_offset: int,
) -> None:
    if not jobs:
        return
    dtype, use_offload, _ = pick_dtype_and_offload()
    style_ref_img = Image.open(style_ref_path).convert("RGB") if style_ref_path else None

    if generator_name == "z_image_turbo":
        from diffusers import ZImagePipeline

        repo = model_id or "Tongyi-MAI/Z-Image-Turbo"
        log.info("Phase A: Loading ZImagePipeline (%s)", repo)
        pipe = ZImagePipeline.from_pretrained(repo, torch_dtype=dtype)
        default_steps, default_guidance = 9, 0.0
    elif generator_name == "flux2_klein":
        from diffusers import Flux2KleinPipeline

        repo = model_id or "black-forest-labs/FLUX.2-klein-4B"
        log.info("Phase A: Loading Flux2KleinPipeline (%s)", repo)
        pipe = Flux2KleinPipeline.from_pretrained(repo, torch_dtype=dtype)
        is_base = "base" in repo.lower()
        default_steps, default_guidance = (28, 3.5) if is_base else (4, 1.0)
    else:
        raise ValueError(f"Unsupported generator: {generator_name}")

    if lora_path:
        log.info("Loading LoRA: %s (scale=%.2f)", lora_path, lora_scale)
        load_kwargs = {"weight_name": lora_weight} if lora_weight else {}
        pipe.load_lora_weights(lora_path, **load_kwargs)
        if hasattr(pipe, "fuse_lora"):
            pipe.fuse_lora(lora_scale=lora_scale)

    if use_offload:
        pipe.enable_model_cpu_offload()
    else:
        pipe.to("cuda")

    gen_device = "cpu" if use_offload else "cuda"

    try:
        for idx, job in enumerate(jobs):
            t0 = time.monotonic()
            prompt = build_prompt(job, trigger_word=trigger_word)
            seed = (abs(hash(job.canonical_key)) + seed_offset + job.attempt * 9973) % (2**31 - 1)
            generator = torch.Generator(device=gen_device).manual_seed(seed)

            kwargs: dict[str, Any] = {
                "prompt": prompt,
                "width": width,
                "height": height,
                "num_inference_steps": default_steps,
                "guidance_scale": default_guidance,
                "generator": generator,
            }
            if generator_name == "flux2_klein" and style_ref_img is not None:
                kwargs["image"] = style_ref_img

            img = pipe(**kwargs).images[0]
            webp_bytes = clamp_white_and_encode_webp(img)
            out_path = scratch_dir / f"{job.canonical_key}_try{job.attempt}.webp"
            out_path.write_bytes(webp_bytes)
            job.image_path = out_path
            job.webp_bytes = webp_bytes
            log.info(
                "Phase A [%d/%d] %s -> %.1f KB (%.2fs)",
                idx + 1, len(jobs), job.canonical_key, len(webp_bytes) / 1024, time.monotonic() - t0,
            )
    finally:
        del pipe
        free_gpu()


def parse_vlm_json(text: str) -> dict[str, Any]:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.IGNORECASE | re.MULTILINE)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError(f"No JSON object found in VLM output: {text[:200]}")
    return json.loads(cleaned[start : end + 1])


def normalize_anchors(raw_anchors: Any, requested: list[str]) -> dict[str, dict[str, float]]:
    """Converts Qwen3-VL 0..1000 bbox_2d [x1,y1,x2,y2] or {x,y} into {name: {x, y}}."""
    result: dict[str, dict[str, float]] = {}
    if not isinstance(raw_anchors, dict):
        return result

    for key, val in raw_anchors.items():
        name = str(key).strip()
        if not name:
            continue
        x = y = None
        if isinstance(val, (list, tuple)):
            if len(val) == 4:
                x = (float(val[0]) + float(val[2])) / 2.0
                y = (float(val[1]) + float(val[3])) / 2.0
            elif len(val) == 2:
                x, y = float(val[0]), float(val[1])
        elif isinstance(val, dict) and "x" in val and "y" in val:
            x, y = float(val["x"]), float(val["y"])
        elif isinstance(val, dict) and "bbox_2d" in val and len(val["bbox_2d"]) == 4:
            b = val["bbox_2d"]
            x = (float(b[0]) + float(b[2])) / 2.0
            y = (float(b[1]) + float(b[3])) / 2.0

        if x is not None and y is not None:
            result[name] = {
                "x": round(max(0.0, min(1000.0, x)), 1),
                "y": round(max(0.0, min(1000.0, y)), 1),
            }

    # Ensure every requested anchor exists with a safe fallback only if VLM used minor casing diffs
    lower_map = {k.lower().replace(" ", "_"): v for k, v in result.items()}
    aligned: dict[str, dict[str, float]] = {}
    for req in requested:
        norm = req.lower().replace(" ", "_")
        if req in result:
            aligned[req] = result[req]
        elif norm in lower_map:
            aligned[req] = lower_map[norm]
    return aligned if aligned else result


def run_phase_b_qa_and_ground(
    jobs: list[AssetJob],
    vlm_model_id: str | None,
) -> tuple[list[AssetJob], list[AssetJob]]:
    """
    Runs batched Qwen3-VL inspection:
      1. Detects any baked-in text/letters/numbers/labels.
      2. Grounds requested component anchors in native 0..1000 coordinates.
      3. Classifies domainTag.
    Returns (passed_jobs, needs_retry_jobs).
    """
    if not jobs:
        return [], []

    from transformers import AutoModelForImageTextToText, AutoProcessor

    dtype, _, vram_gb = pick_dtype_and_offload()
    default_vlm = "Qwen/Qwen3-VL-8B-Instruct" if vram_gb >= 20.0 else "Qwen/Qwen3-VL-4B-Instruct"
    repo = vlm_model_id or default_vlm
    log.info("Phase B: Loading %s for OCR QA + 0..1000 anchor grounding", repo)

    processor = AutoProcessor.from_pretrained(repo)
    model = AutoModelForImageTextToText.from_pretrained(
        repo,
        torch_dtype=dtype,
        device_map="auto",
    )
    model.eval()

    passed: list[AssetJob] = []
    retry_queue: list[AssetJob] = []

    try:
        for idx, job in enumerate(jobs):
            assert job.image_path is not None
            t0 = time.monotonic()
            pil_img = Image.open(job.image_path).convert("RGB")

            anchors_spec = json.dumps(job.requested_anchors)
            vlm_prompt = (
                "Inspect this technical illustration carefully and reply with ONLY valid JSON.\n"
                "Tasks:\n"
                "1. Check if the image contains ANY baked-in text, letters, words, numbers, labels, "
                "equations, or watermarks. Set \"has_baked_text\": true if any readable or gibberish "
                "characters appear anywhere in the image, else false.\n"
                f"2. Locate each requested component in {anchors_spec} using normalized 0..1000 "
                "bounding boxes [x1, y1, x2, y2] where (0,0) is top-left and (1000,1000) is bottom-right. "
                "Omit any component not visible.\n"
                "3. Choose one domain_tag from: physics, biology, chemistry, cs, engineering, "
                "mechanics, medicine, math, economics, earth, general.\n"
                "Return exact JSON shape:\n"
                "{\"has_baked_text\": false, \"detected_text\": \"\", \"domain_tag\": \"physics\", "
                "\"anchors\": {\"component_name\": [x1, y1, x2, y2]}}"
            )

            messages = [
                {
                    "role": "user",
                    "content": [
                        {"type": "image", "image": pil_img},
                        {"type": "text", "text": vlm_prompt},
                    ],
                }
            ]
            inputs = processor.apply_chat_template(
                messages,
                tokenize=True,
                add_generation_prompt=True,
                return_dict=True,
                return_tensors="pt",
            ).to(model.device)

            with torch.inference_mode():
                generated_ids = model.generate(
                    **inputs,
                    max_new_tokens=384,
                    do_sample=False,
                )
            trimmed = generated_ids[0][inputs["input_ids"].shape[1] :]
            raw_text = processor.decode(trimmed, skip_special_tokens=True)

            try:
                parsed = parse_vlm_json(raw_text)
            except Exception as exc:
                job.error = f"VLM JSON parse error: {exc}"
                log.warning("Phase B [%d/%d] %s parse error: %s", idx + 1, len(jobs), job.canonical_key, exc)
                retry_queue.append(job)
                continue

            has_text = bool(parsed.get("has_baked_text", False))
            detected = str(parsed.get("detected_text", "")).strip()
            domain = str(parsed.get("domain_tag", job.domain_tag)).strip().lower()
            anchors = normalize_anchors(parsed.get("anchors", {}), job.requested_anchors)

            if has_text:
                job.error = f"Baked-in text detected: {detected[:120]}"
                log.info(
                    "Phase B [%d/%d] REJECT (baked text: %r) %s (%.2fs)",
                    idx + 1, len(jobs), detected[:40], job.canonical_key, time.monotonic() - t0,
                )
                retry_queue.append(job)
                continue

            if job.requested_anchors and not anchors:
                job.error = "No requested anchors grounded"
                log.info(
                    "Phase B [%d/%d] REJECT (0 anchors) %s (%.2fs)",
                    idx + 1, len(jobs), job.canonical_key, time.monotonic() - t0,
                )
                retry_queue.append(job)
                continue

            if domain in ALLOWED_DOMAINS:
                job.domain_tag = domain
            job.anchors = anchors
            job.error = None
            passed.append(job)
            log.info(
                "Phase B [%d/%d] PASS %s | domain=%s | anchors=%d (%.2fs)",
                idx + 1, len(jobs), job.canonical_key, job.domain_tag, len(anchors), time.monotonic() - t0,
            )
    finally:
        del model, processor
        free_gpu()

    return passed, retry_queue


def load_seed_jobs(seed_file: Path, max_items: int) -> list[AssetJob]:
    jobs: list[AssetJob] = []
    with seed_file.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            row = json.loads(line)
            jobs.append(
                AssetJob(
                    canonical_key=row["canonicalKey"],
                    prompt_description=row["promptDescription"],
                    requested_anchors=list(row.get("requestedAnchors") or []),
                    domain_tag=row.get("domainTag", "general"),
                )
            )
            if len(jobs) >= max_items:
                break
    return jobs


def process_batch(
    jobs: list[AssetJob],
    args: argparse.Namespace,
    client: TeachingBoardClient | None,
) -> tuple[int, int]:
    """Runs Phase A -> Phase B -> optional 1-shot retry -> /register or /fail."""
    registered = 0
    failed = 0
    source_type = f"batch_{args.generator}_webp"

    with tempfile.TemporaryDirectory(prefix="tb_hero_") as tmp:
        scratch = Path(tmp)

        # Round 1
        run_phase_a_generate(
            jobs=jobs,
            scratch_dir=scratch,
            generator_name=args.generator,
            model_id=args.model_id,
            lora_path=args.lora,
            lora_weight=args.lora_weight,
            lora_scale=args.lora_scale,
            trigger_word=args.trigger_word,
            style_ref_path=args.style_ref,
            width=args.width,
            height=args.height,
            seed_offset=args.seed,
        )
        passed, retry_jobs = run_phase_b_qa_and_ground(jobs, args.vlm_model_id)

        # Round 2 (1 automatic retry with fresh seed for OCR/grounding rejects)
        final_failed: list[AssetJob] = []
        if retry_jobs and not args.no_retry:
            log.info("Retrying %d rejected jobs with fresh seeds...", len(retry_jobs))
            for j in retry_jobs:
                j.attempt += 1
            run_phase_a_generate(
                jobs=retry_jobs,
                scratch_dir=scratch,
                generator_name=args.generator,
                model_id=args.model_id,
                lora_path=args.lora,
                lora_weight=args.lora_weight,
                lora_scale=args.lora_scale,
                trigger_word=args.trigger_word,
                style_ref_path=args.style_ref,
                width=args.width,
                height=args.height,
                seed_offset=args.seed + 100_003,
            )
            passed_r2, final_failed = run_phase_b_qa_and_ground(retry_jobs, args.vlm_model_id)
            passed.extend(passed_r2)
        else:
            final_failed = retry_jobs

        # Upload verified assets (or dump locally in --dry-run-dir)
        for job in passed:
            if args.dry_run_dir:
                out_dir = Path(args.dry_run_dir)
                out_dir.mkdir(parents=True, exist_ok=True)
                assert job.webp_bytes is not None
                (out_dir / f"{job.canonical_key}.webp").write_bytes(job.webp_bytes)
                (out_dir / f"{job.canonical_key}.json").write_text(
                    json.dumps(
                        {
                            "canonicalKey": job.canonical_key,
                            "domainTag": job.domain_tag,
                            "anchors": job.anchors,
                        },
                        indent=2,
                    ),
                    encoding="utf-8",
                )
                registered += 1
                continue

            assert client is not None
            try:
                client.register(
                    job=job,
                    source_type=source_type,
                    style_version=args.style_version,
                )
                registered += 1
                log.info("Registered %s", job.canonical_key)
            except Exception as exc:
                failed += 1
                log.error("Upload failed for %s: %s", job.canonical_key, exc)
                if args.mode == "queue":
                    client.fail(job.canonical_key, f"Register HTTP error: {exc}")

        for job in final_failed:
            failed += 1
            log.warning("Final reject %s: %s", job.canonical_key, job.error)
            if client is not None and args.mode == "queue" and not args.dry_run_dir:
                client.fail(job.canonical_key, job.error or "QA rejected")

    return registered, failed


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="TeachingBoard GPU Hero Asset Batch Worker")
    p.add_argument("--mode", choices=["queue", "seed"], default="queue")
    p.add_argument("--api-url", default=os.getenv("TEACHING_BOARD_API_URL", "http://localhost:8080"))
    p.add_argument("--worker-key", default=os.getenv("ASSET_WORKER_KEY", ""))
    p.add_argument("--worker-id", default=f"{socket.gethostname()}-{os.getpid()}")
    p.add_argument("--seed-file", type=Path, help="JSONL file when --mode seed")
    p.add_argument("--dry-run-dir", type=Path, help="Save WebP+JSON locally without calling /register")

    p.add_argument("--generator", choices=["z_image_turbo", "flux2_klein"], default="z_image_turbo")
    p.add_argument("--model-id", default=None, help="Optional HF repo override")
    p.add_argument("--vlm-model-id", default=None, help="Optional Qwen3-VL repo override")
    p.add_argument("--lora", default=None, help="Local path or HF repo for house-style LoRA")
    p.add_argument("--lora-weight", default=None, help="Optional .safetensors filename inside LoRA repo")
    p.add_argument("--lora-scale", type=float, default=0.85)
    p.add_argument("--trigger-word", default=None, help="Optional LoRA trigger word")
    p.add_argument("--style-ref", default=None, help="Reference image path (flux2_klein Day-1 style lock)")
    p.add_argument("--style-version", default="v1")

    p.add_argument("--width", type=int, default=1024)   # Exact 4:3 matching (56, 28, 288, 216)
    p.add_argument("--height", type=int, default=768)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--batch-size", type=int, default=40, help="Jobs per Phase A/B VRAM swap")
    p.add_argument("--lease-seconds", type=int, default=1800)
    p.add_argument("--max-items", type=int, default=500, help="Hard cap on total items processed")
    p.add_argument("--max-minutes", type=float, default=50.0, help="Hard runtime cap (budget safety)")
    p.add_argument("--no-retry", action="store_true", help="Disable 1-shot retry on QA reject")
    return p.parse_args()


def main() -> int:
    args = parse_args()
    deadline = time.monotonic() + args.max_minutes * 60.0

    client: TeachingBoardClient | None = None
    if not args.dry_run_dir:
        if not args.worker_key:
            log.error("Missing --worker-key (or ASSET_WORKER_KEY env var). Use --dry-run-dir for local testing.")
            return 2
        client = TeachingBoardClient(args.api_url, args.worker_key)

    total_processed = total_registered = total_failed = 0

    if args.mode == "seed":
        if not args.seed_file or not args.seed_file.exists():
            log.error("--seed-file is required in seed mode")
            return 2
        all_jobs = load_seed_jobs(args.seed_file, args.max_items)
        for i in range(0, len(all_jobs), args.batch_size):
            if time.monotonic() >= deadline:
                log.info("Reached --max-minutes cap; exiting cleanly.")
                break
            chunk = all_jobs[i : i + args.batch_size]
            reg, fail = process_batch(chunk, args, client)
            total_processed += len(chunk)
            total_registered += reg
            total_failed += fail
    else:
        assert client is not None
        while total_processed < args.max_items and time.monotonic() < deadline:
            remaining = args.max_items - total_processed
            claim_n = min(args.batch_size, remaining)
            jobs = client.claim(args.worker_id, limit=claim_n, lease_seconds=args.lease_seconds)
            if not jobs:
                log.info("Queue empty; exiting cleanly.")
                break
            log.info("Claimed %d jobs from backfill queue", len(jobs))
            reg, fail = process_batch(jobs, args, client)
            total_processed += len(jobs)
            total_registered += reg
            total_failed += fail

    log.info(
        "Done | processed=%d | registered=%d | failed=%d",
        total_processed, total_registered, total_failed,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
