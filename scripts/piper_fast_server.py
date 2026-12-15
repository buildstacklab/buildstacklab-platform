#!/usr/bin/env python3
"""
In-memory FastAPI server for Piper TTS (/v1/audio/speech).
Preloads PiperVoice once at startup so requests synthesize in ~150-300 ms
instead of spawning a subprocess and reloading the ONNX model on every call.
"""

from __future__ import annotations

import io
import os
import wave
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import Response
from piper.config import SynthesisConfig
from piper.voice import PiperVoice
from pydantic import BaseModel

DATA_DIR = Path(os.getenv("DATA_DIR", "/data"))
DEFAULT_MODEL = os.getenv("DEFAULT_MODEL", "en_US-lessac-medium")
API_KEY = os.getenv("API_KEY", "").strip()
PORT = int(os.getenv("PORT", "5000"))

_VOICES: dict[str, PiperVoice] = {}


class SpeechRequest(BaseModel):
    model: str | None = None
    input: str
    voice: str | None = None
    response_format: str = "wav"
    speed: float = 1.0


def get_voice(name: str) -> PiperVoice:
    safe = Path(name).name
    if safe not in _VOICES:
        onnx_path = DATA_DIR / f"{safe}.onnx"
        if not onnx_path.is_file():
            raise HTTPException(status_code=404, detail=f"Voice model not found: {safe}")
        _VOICES[safe] = PiperVoice.load(str(onnx_path))
    return _VOICES[safe]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if (DATA_DIR / f"{DEFAULT_MODEL}.onnx").is_file():
        get_voice(DEFAULT_MODEL)
    yield


app = FastAPI(title="BuildStackLab Fast Piper TTS", lifespan=lifespan)


@app.get("/health")
def health() -> dict[str, object]:
    return {"status": "ok", "loaded_voices": list(_VOICES.keys())}


@app.post("/v1/audio/speech")
def synthesize(req: SpeechRequest, authorization: str | None = Header(default=None)) -> Response:
    if API_KEY:
        provided = (authorization or "").removeprefix("Bearer ").strip()
        if provided != API_KEY:
            raise HTTPException(status_code=401, detail="Invalid API key")

    text = (req.input or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="input is required")

    voice_name = (req.voice or req.model or DEFAULT_MODEL).strip() or DEFAULT_MODEL
    voice = get_voice(voice_name)
    length_scale = 1.0 / max(0.5, min(2.0, req.speed or 1.0))

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        voice.synthesize_wav(text, wav_file, syn_config=SynthesisConfig(length_scale=length_scale))

    return Response(content=buf.getvalue(), media_type="audio/wav")


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")
