import asyncio
import html
import ipaddress
import json
import re
import socket
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.config import settings
from app.core.auth.dependencies import get_current_user
from app.core.models import User

router = APIRouter(prefix="/ai", tags=["ai"])


def _call_ollama_sync(prompt: str, system: str = "", format_json: bool = False) -> str:
    payload: dict[str, Any] = {
        "model": settings.ollama_model,
        "prompt": prompt,
        "stream": False,
    }
    if system:
        payload["system"] = system
    if format_json:
        payload["format"] = "json"
    req = urllib.request.Request(
        f"{settings.ollama_url.rstrip('/')}/api/generate",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return str(data.get("response", "")).strip()


async def call_ollama(prompt: str, system: str = "", format_json: bool = False) -> str | None:
    try:
        return await asyncio.to_thread(_call_ollama_sync, prompt, system, format_json)
    except Exception:
        return None


class FieldHelpIn(BaseModel):
    entity_label: str
    field_label: str
    field_name: str
    data_type: str
    validation_regex: str | None = None
    current_description: str | None = None


@router.post("/field-help")
async def generate_field_help(body: FieldHelpIn, _: User = Depends(get_current_user)):
    prompt = (
        f"Spiega in italiano in 1-2 frasi brevi e pratiche cosa inserire nel campo '{body.field_label}' "
        f"(chiave: {body.field_name}, tipo: {body.data_type}) per una scheda '{body.entity_label}'."
    )
    if body.validation_regex:
        prompt += f" Il valore deve rispettare questa regex: {body.validation_regex}."
    if body.current_description:
        prompt += f" Nota esistente: {body.current_description}."
    prompt += " Includi un breve esempio concreto."

    ai_text = await call_ollama(prompt, system="Sei un assistente conciso per un database personale chiamato LifeHub.")
    if ai_text:
        return {"help_text": ai_text, "source": "ollama", "model": settings.ollama_model}

    # Deterministic fallback when local Ollama is not running
    type_hints = {
        "string": "testo breve",
        "text": "testo lungo o note dettagliate",
        "integer": "numero intero",
        "number": "numero decimale",
        "boolean": "valore Sì/No",
        "date": "data nel formato YYYY-MM-DD",
        "file_path": "percorso locale di un file (es. Documents/file.pdf)",
        "enum": "una delle opzioni disponibili",
    }
    hint = type_hints.get(body.data_type, body.data_type)
    regex_hint = f" Deve rispettare il pattern `{body.validation_regex}`." if body.validation_regex else ""
    return {
        "help_text": f"Inserisci {hint} per «{body.field_label}» in {body.entity_label}.{regex_hint} (Ollama offline: testo generato localmente senza LLM)",
        "source": "fallback",
        "model": None,
    }


class ArticleExtractIn(BaseModel):
    url: str | None = None
    raw_text: str | None = None


def _validate_public_url(url: str) -> str:
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Solo URL http:// o https:// sono consentiti")
    host = parsed.hostname
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ValueError(f"Host non risolvibile: {host}") from exc
    if not infos:
        raise ValueError("Nessun indirizzo IP trovato per l'host")
    for info in infos:
        ip_str = info[4][0]
        ip_obj = ipaddress.ip_address(ip_str)
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_multicast or ip_obj.is_reserved or ip_obj.is_unspecified:
            raise ValueError("Accesso a indirizzi di rete privati o locali bloccato")
    return parsed.geturl()


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _validate_public_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _fetch_url_sync(url: str) -> tuple[str, str]:
    safe_url = _validate_public_url(url)
    opener = urllib.request.build_opener(_SafeRedirectHandler())
    req = urllib.request.Request(safe_url, headers={"User-Agent": "LifeHub/0.5"})
    with opener.open(req, timeout=15) as resp:
        raw = resp.read(512_000).decode("utf-8", errors="ignore")
    title_match = re.search(r"<title[^>]*>(.*?)</title>", raw, re.IGNORECASE | re.DOTALL)
    title = html.unescape(re.sub(r"\s+", " ", title_match.group(1)).strip()) if title_match else ""
    cleaned = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", raw, flags=re.IGNORECASE | re.DOTALL)
    text_only = html.unescape(re.sub(r"<[^>]+>", " ", cleaned))
    text_only = re.sub(r"\s+", " ", text_only).strip()
    return title, text_only


@router.post("/article-extract")
async def extract_article_info(body: ArticleExtractIn, _: User = Depends(get_current_user)):
    if not body.url and not body.raw_text:
        raise HTTPException(422, "Provide url or raw_text")

    fetched_title = ""
    text_content = body.raw_text or ""
    if body.url:
        try:
            fetched_title, page_text = await asyncio.to_thread(_fetch_url_sync, body.url)
            if not text_content:
                text_content = page_text
        except Exception as exc:
            if not text_content:
                raise HTTPException(422, f"Could not fetch URL: {exc}")

    words = len(text_content.split())
    reading_mins = max(1, round(words / 220)) if words else 1
    excerpt = text_content[:6000]

    prompt = (
        "Analizza questo articolo e restituisci SOLO un oggetto JSON valido con le chiavi: "
        '{"title": "...", "subject": "...", "topic": "...", "authors": "...", "summary": "..."}. '
        "Il campo summary deve essere un riassunto chiaro in italiano di 3-5 frasi.\n\n"
        f"Titolo rilevato: {fetched_title}\nURL: {body.url or ''}\nTesto:\n{excerpt}"
    )
    ai_raw = await call_ollama(prompt, format_json=True)
    if ai_raw:
        try:
            parsed = json.loads(ai_raw)
            return {
                "title": parsed.get("title") or fetched_title or "Articolo",
                "subject": parsed.get("subject") or "",
                "topic": parsed.get("topic") or "",
                "authors": parsed.get("authors") or "",
                "length_minutes": reading_mins,
                "word_count": words,
                "summary": parsed.get("summary") or "",
                "source": "ollama",
            }
        except json.JSONDecodeError:
            pass

    return {
        "title": fetched_title or "Articolo",
        "subject": "",
        "topic": "",
        "authors": "",
        "length_minutes": reading_mins,
        "word_count": words,
        "summary": text_content[:450] + ("…" if len(text_content) > 450 else ""),
        "source": "fallback",
    }


class VoiceCommandIn(BaseModel):
    transcript: str
    current_module: str | None = None


@router.post("/voice-command")
async def parse_voice_command(body: VoiceCommandIn, _: User = Depends(get_current_user)):
    text = body.transcript.strip()
    if not text:
        raise HTTPException(422, "Empty transcript")

    prompt = (
        "Sei il parser vocale di LifeHub. Interpreta il comando dell'utente in JSON con questo schema:\n"
        '{"action": "navigate" | "search" | "prefill", "target": "...", "fields": {...}, "reply": "..."}\n'
        "Regole:\n"
        "- Se vuole aprire una sezione: action='navigate', target uno tra: '/', '/modules/people', '/modules/places', '/modules/events', '/modules/knowledge', '/timeline', '/settings'.\n"
        "- Se vuole cercare qualcosa: action='search', target=query di ricerca.\n"
        "- Se vuole aggiungere/creare un elemento (persona, luogo, evento, articolo, progetto, veicolo): "
        "action='prefill', target='people'|'places'|'events'|'knowledge:article'|'knowledge:project'|'knowledge:vehicle', fields={chiave: valore}.\n"
        f"Modulo attuale: {body.current_module or 'home'}\nComando vocale: {text}"
    )
    ai_raw = await call_ollama(prompt, format_json=True)
    if ai_raw:
        try:
            parsed = json.loads(ai_raw)
            if "action" in parsed:
                parsed["source"] = "ollama"
                return parsed
        except json.JSONDecodeError:
            pass

    # Fast deterministic fallback
    lower = text.lower()
    nav_map = {
        "persone": "/modules/people",
        "people": "/modules/people",
        "luoghi": "/modules/places",
        "posti": "/modules/places",
        "places": "/modules/places",
        "eventi": "/modules/events",
        "events": "/modules/events",
        "knowledge": "/modules/knowledge",
        "articoli": "/modules/knowledge",
        "progetti": "/modules/knowledge",
        "veicoli": "/modules/knowledge",
        "auto": "/modules/knowledge",
        "timeline": "/timeline",
        "calendario": "/timeline",
        "home": "/",
        "impostazioni": "/settings",
    }
    if any(w in lower for w in ("vai", "apri", "mostra", "go to", "open")):
        for kw, path in nav_map.items():
            if kw in lower:
                return {"action": "navigate", "target": path, "fields": {}, "reply": f"Apro {kw}", "source": "fallback"}

    if lower.startswith(("cerca ", "trova ", "search ")):
        q = re.sub(r"^(cerca|trova|search)\s+", "", text, flags=re.IGNORECASE).strip()
        return {"action": "search", "target": q, "fields": {}, "reply": f"Cerco '{q}'", "source": "fallback"}

    if any(w in lower for w in ("aggiungi persona", "nuova persona")):
        name = re.sub(r".*(aggiungi|nuova)\s+persona\s*", "", text, flags=re.IGNORECASE).strip()
        return {"action": "prefill", "target": "people", "fields": {"display_name": name}, "reply": f"Preparo scheda persona: {name}", "source": "fallback"}

    if any(w in lower for w in ("aggiungi luogo", "nuovo luogo", "aggiungi posto")):
        name = re.sub(r".*(aggiungi|nuovo)\s+(luogo|posto)\s*", "", text, flags=re.IGNORECASE).strip()
        return {"action": "prefill", "target": "places", "fields": {"name": name}, "reply": f"Preparo scheda luogo: {name}", "source": "fallback"}

    if any(w in lower for w in ("aggiungi evento", "nuovo evento")):
        title = re.sub(r".*(aggiungi|nuovo)\s+evento\s*", "", text, flags=re.IGNORECASE).strip()
        return {"action": "prefill", "target": "events", "fields": {"title": title}, "reply": f"Preparo evento: {title}", "source": "fallback"}

    return {"action": "search", "target": text, "fields": {}, "reply": f"Cerco '{text}'", "source": "fallback"}


class TranslateIn(BaseModel):
    text: str
    target_lang: str = "en"


@router.post("/translate")
async def translate_text(body: TranslateIn, _: User = Depends(get_current_user)):
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Empty text")
    lang_names = {
        "it": "italiano",
        "en": "inglese",
        "es": "spagnolo",
        "fr": "francese",
        "de": "tedesco",
    }
    target = lang_names.get(body.target_lang.lower(), body.target_lang)
    prompt = (
        f"Traduci il seguente testo in {target}. "
        "Restituisci SOLO la traduzione, senza commenti o virgolette.\n\n"
        f"{text}"
    )
    translated = await call_ollama(prompt, system="Sei un traduttore preciso e naturale.")
    if translated:
        return {"translated_text": translated, "target_lang": body.target_lang, "source": "ollama"}
    return {
        "translated_text": f"[Ollama offline — traduzione in {target} non disponibile]\n{text}",
        "target_lang": body.target_lang,
        "source": "fallback",
    }
