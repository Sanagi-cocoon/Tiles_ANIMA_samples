#!/usr/bin/env python3
"""Build public manifest.json (and manifest.js for local file:// preview).

Scans:
  - master/                          (style-less master baseline images + optional .json metadata)
  - outputs/pivot/<sessionId>/       (session.json + image files; baseline items are excluded)
  - data/artist_catalog.json         (optional objective style attributes: coloring / lineart / tone)

Public privacy / data rules:
  - Strips personal ratings (pivot/favorite/excluded), roles, Style Trigger / Reason notes,
    and per-image/session timestamps.
  - Excludes `kind == "baseline"` items inside outputs/pivot/ (baselines live in master/).
  - Deduplicates items with identical prompts (exact match on resolvedPrompt, preserving
    distinct blend ratio combinations).

Outputs (at repo root):
  - manifest.json
  - manifest.js
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
MASTER_DIR = ROOT_DIR / "master"
PIVOT_DIR = ROOT_DIR / "outputs" / "pivot"
CATALOG_PATH = ROOT_DIR / "data" / "artist_catalog.json"
MANIFEST_JSON_PATH = ROOT_DIR / "manifest.json"
MANIFEST_JS_PATH = ROOT_DIR / "manifest.js"

ALLOWED_IMAGE_EXTS = {".png", ".webp", ".jpg", ".jpeg", ".svg"}
AT_TAG_RE = re.compile(r"@[A-Za-z0-9_\-\.\(\)]+")
NUM_TOKEN_RE = re.compile(r"\d+")
DATE_PREFIX_RE = re.compile(r"^\d{8}_\d{6}_(\d{6,14})$")
TITLE_TIMESTAMP_RE = re.compile(r"\s*\d{4}/\d{2}/\d{2}(?:\s+\d{2}:\d{2}(?::\d{2})?)?")


def extract_seed_from_stem(stem: str) -> int | None:
    """Extract generation seed from filenames like 20261225_112538_1026181681 or 01_baseline_469352474."""
    m = DATE_PREFIX_RE.match(stem)
    if m:
        return int(m.group(1))
    # Prefer the LAST 6..14 digit token in the filename so leading YYYYMMDD dates aren't picked
    tokens = [t for t in NUM_TOKEN_RE.findall(stem) if 6 <= len(t) <= 14]
    if tokens:
        return int(tokens[-1])
    return None


def clean_master_title(stem: str, seed: int | None) -> str:
    if DATE_PREFIX_RE.match(stem) and seed is not None:
        return f"Master #{seed}"
    return stem


def clean_session_title(raw_title: str) -> str:
    cleaned = TITLE_TIMESTAMP_RE.sub("", raw_title or "").strip()
    return re.sub(r"\s{2,}", " ", cleaned) or raw_title


def normalize_artist_tag(raw: str) -> str:
    s = (raw or "").strip()
    if not s:
        return ""
    if not s.startswith("@"):
        s = "@" + s
    return s


def normalize_prompt_for_match(prompt: str) -> str:
    """Normalize a prompt for master-prompt matching (whitespace/newline normalized)."""
    s = (prompt or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    s = re.sub(r"\s+", " ", s)
    return s


def format_weighted_blend_tags(blend_axes: list[dict[str, Any]]) -> str:
    active = [ax for ax in blend_axes if ax.get("tag") and int(ax.get("percent") or 0) > 0]
    parts: list[str] = []
    for ax in active:
        tag = str(ax["tag"])
        pct = int(ax["percent"])
        if len(active) == 1 or pct >= 100:
            parts.append(tag)
        else:
            escaped = tag.replace("(", r"\(").replace(")", r"\)")
            parts.append(f"({escaped}:{pct / 100:.2f})")
    return ", ".join(parts)


def synthesize_blend_prompt(raw_prompt: str, blend_axes: list[dict[str, Any]]) -> str:
    """Reflect multi-axis Conditioning Blend ratios into resolvedPrompt as weighted tags."""
    prompt = (raw_prompt or "").strip()
    active = [ax for ax in blend_axes if ax.get("tag") and int(ax.get("percent") or 0) > 0]
    if not prompt or len(active) < 2:
        return prompt

    weighted = format_weighted_blend_tags(active)
    if not weighted or weighted in prompt:
        return prompt

    csv_tags = ", ".join(str(ax["tag"]) for ax in active)
    csv_re = re.compile(re.escape(csv_tags), re.IGNORECASE)
    if csv_re.search(prompt):
        return csv_re.sub(lambda _: weighted, prompt, count=1)

    first_re = re.compile(re.escape(str(active[0]["tag"])), re.IGNORECASE)
    if first_re.search(prompt):
        return first_re.sub(lambda _: weighted, prompt, count=1)

    subj_re = re.compile(r"(\b(?:solo|1girl|1boy)\s*,)", re.IGNORECASE)
    if subj_re.search(prompt):
        return subj_re.sub(lambda m: f"{m.group(1)} {weighted},", prompt, count=1)

    return f"{weighted}, {prompt}"


def exact_prompt_key(item: dict[str, Any], blend_axes_raw: list[dict[str, Any]]) -> str:
    """Build exact-match deduplication key.

    For standard/overlay items: exact trimmed resolvedPrompt (with CRLF normalized).
    For true blend items: exact per-axis prompts + percents so distinct ratios aren't collapsed.
    """
    resolved = str(item.get("resolvedPrompt") or "").replace("\r\n", "\n").strip()
    if item.get("kind") == "blend" and blend_axes_raw:
        parts = []
        for ax in blend_axes_raw:
            if not isinstance(ax, dict):
                continue
            tag = normalize_artist_tag(str(ax.get("tag") or ""))
            pct = int(round(float(ax.get("percent") or 0)))
            ax_prompt = str(ax.get("prompt") or resolved).replace("\r\n", "\n").strip()
            parts.append(f"{tag}:{pct}:{ax_prompt}")
        if parts:
            return "BLEND::" + "||".join(parts)
    return resolved


def extract_artist_tags(item: dict[str, Any], session_settings: dict[str, Any]) -> list[str]:
    """Extract normalized @artist tags associated with an item (deduped, order-preserving)."""
    tags: list[str] = []
    seen: set[str] = set()

    def add(t: str) -> None:
        norm = normalize_artist_tag(t)
        key = norm.lower()
        if norm and key not in seen:
            seen.add(key)
            tags.append(norm)

    blend_axes = item.get("blendAxes") or []
    if isinstance(blend_axes, list):
        for ax in blend_axes:
            if isinstance(ax, dict) and ax.get("tag"):
                for found in AT_TAG_RE.findall(str(ax["tag"])):
                    add(found)

    raw_artist = str(item.get("artistTag") or "").strip()
    if raw_artist:
        found_tags = AT_TAG_RE.findall(raw_artist)
        if found_tags:
            for found in found_tags:
                add(found)
        else:
            for part in raw_artist.split(","):
                if part.strip():
                    add(part.strip())

    anchor = str(item.get("pivotAnchorTag") or "").strip()
    if anchor and item.get("kind") != "baseline":
        for found in AT_TAG_RE.findall(anchor):
            add(found)

    if item.get("kind") == "anchor_only" and not tags:
        s_anchor = str(session_settings.get("pivotAnchorTag") or "")
        for found in AT_TAG_RE.findall(s_anchor):
            add(found)

    return tags


def load_artist_catalog(path: Path) -> dict[str, dict[str, Any]]:
    """Load only objective public style metadata (no personal ratings or session notes)."""
    if not path.is_file():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"[warn] Failed to parse {path}: {exc}", file=sys.stderr)
        return {}

    if not isinstance(raw, list):
        return {}

    catalog: dict[str, dict[str, Any]] = {}
    for entry in raw:
        if not isinstance(entry, dict) or not entry.get("tag"):
            continue
        norm = normalize_artist_tag(str(entry["tag"]))
        catalog[norm.lower()] = {
            "tag": norm,
            "displayName": str(entry.get("displayName") or norm),
            "coloring": str(entry.get("coloring") or ""),
            "lineart": str(entry.get("lineart") or ""),
            "tone": str(entry.get("tone") or ""),
        }
    return catalog


def load_masters() -> list[dict[str, Any]]:
    """Load style-less master baseline images from master/.

    Supported conventions:
      1. Optional master/masters.json list of { image, title?, basePrompt?, seed?, sessionIds?, isDefault? }
      2. Optional sidecar master/<stem>.json alongside master/<stem>.(png|webp|jpg|svg)
      3. Zero-config image drop: filename seed extraction (e.g. 01_baseline_469352474.png)
         or filename matching sessionId, or default.(png|webp|jpg|svg).
    """
    if not MASTER_DIR.is_dir():
        return []

    masters_by_image: dict[str, dict[str, Any]] = {}

    # 1. Optional master/masters.json
    index_file = MASTER_DIR / "masters.json"
    if index_file.is_file():
        try:
            raw_list = json.loads(index_file.read_text(encoding="utf-8"))
            if isinstance(raw_list, list):
                for entry in raw_list:
                    if not isinstance(entry, dict) or not entry.get("image"):
                        continue
                    img_path = MASTER_DIR / Path(str(entry["image"])).name
                    if not img_path.is_file() or img_path.suffix.lower() not in ALLOWED_IMAGE_EXTS:
                        continue
                    rel = img_path.relative_to(ROOT_DIR).as_posix()
                    masters_by_image[rel] = {
                        "id": str(entry.get("id") or img_path.stem),
                        "title": str(entry.get("title") or img_path.stem),
                        "image": rel,
                        "filename": img_path.name,
                        "basePrompt": normalize_prompt_for_match(str(entry.get("basePrompt") or "")),
                        "seed": entry.get("seed"),
                        "sessionIds": [str(x) for x in (entry.get("sessionIds") or [])],
                        "isDefault": bool(entry.get("isDefault") or img_path.stem.lower() in ("default", "master")),
                    }
        except Exception as exc:
            print(f"[warn] Failed to parse {index_file}: {exc}", file=sys.stderr)

    # 2. Scan all image files in master/
    for img_path in sorted(MASTER_DIR.iterdir(), key=lambda p: p.name.lower()):
        if not img_path.is_file() or img_path.suffix.lower() not in ALLOWED_IMAGE_EXTS:
            continue
        rel = img_path.relative_to(ROOT_DIR).as_posix()
        if rel in masters_by_image:
            continue

        sidecar_path = img_path.with_suffix(".json")
        meta: dict[str, Any] = {}
        if sidecar_path.is_file():
            try:
                loaded = json.loads(sidecar_path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    meta = loaded
            except Exception as exc:
                print(f"[warn] Failed to parse {sidecar_path}: {exc}", file=sys.stderr)

        # Extract seed from sidecar or filename
        seed = meta.get("seed")
        if seed is None:
            settings = meta.get("settings") if isinstance(meta.get("settings"), dict) else {}
            seed = settings.get("seed")
        if seed is None:
            seed = extract_seed_from_stem(img_path.stem)

        base_prompt = meta.get("basePrompt") or (
            meta.get("settings", {}).get("basePrompt")
            if isinstance(meta.get("settings"), dict)
            else ""
        )

        masters_by_image[rel] = {
            "id": str(meta.get("id") or img_path.stem),
            "title": str(meta.get("title") or clean_master_title(img_path.stem, seed)),
            "image": rel,
            "filename": img_path.name,
            "basePrompt": normalize_prompt_for_match(str(base_prompt or "")),
            "seed": seed,
            "sessionIds": [str(x) for x in (meta.get("sessionIds") or [])],
            "isDefault": bool(meta.get("isDefault") or img_path.stem.lower() in ("default", "master")),
        }

    return list(masters_by_image.values())


def match_master_for_session(
    masters: list[dict[str, Any]],
    session_id: str,
    base_prompt: str,
    seed: Any,
) -> dict[str, Any] | None:
    if not masters:
        return None

    norm_bp = normalize_prompt_for_match(base_prompt)

    # 1. Explicit sessionId list or filename == sessionId
    for m in masters:
        if session_id in m["sessionIds"] or m["id"] == session_id:
            return m

    # 2. Exact normalized basePrompt match
    if norm_bp:
        for m in masters:
            if m["basePrompt"] and m["basePrompt"] == norm_bp:
                return m

    # 3. Seed match
    if seed is not None:
        seed_str = str(seed)
        for m in masters:
            if m["seed"] is not None and str(m["seed"]) == seed_str:
                return m

    # 4. Explicit default master
    for m in masters:
        if m["isDefault"]:
            return m

    # 5. If only a single unpinned master exists (no basePrompt/seed/sessionIds), use it as fallback
    unpinned = [
        m for m in masters if not m["basePrompt"] and m["seed"] is None and not m["sessionIds"]
    ]
    if len(unpinned) == 1:
        return unpinned[0]

    return None


def resolve_image_path(session_dir: Path, item: dict[str, Any]) -> Path | None:
    filename = str(item.get("filename") or "").strip()
    if filename:
        candidate = session_dir / Path(filename).name
        if candidate.is_file() and candidate.suffix.lower() in ALLOWED_IMAGE_EXTS:
            return candidate
        stem = candidate.stem
        for ext in (".webp", ".png", ".jpg", ".jpeg", ".svg"):
            alt = session_dir / f"{stem}{ext}"
            if alt.is_file():
                return alt
    return None


def detect_queue_mode(settings: dict[str, Any], items: list[dict[str, Any]]) -> str:
    explicit = str(settings.get("queueMode") or "").strip().lower()
    if explicit in ("single", "overlay", "blend"):
        return explicit
    if any(i.get("kind") == "blend" or i.get("blendAxes") for i in items):
        return "blend"
    if str(settings.get("pivotAnchorTag") or "").strip():
        return "overlay"
    return "single"


def build_manifest() -> tuple[dict[str, Any], dict[str, int]]:
    catalog = load_artist_catalog(CATALOG_PATH)
    masters = load_masters()

    sessions_out: list[dict[str, Any]] = []
    items_out: list[dict[str, Any]] = []
    artist_stats: dict[str, dict[str, Any]] = {}
    master_usage: dict[str, int] = {m["id"]: 0 for m in masters}

    seen_prompts: set[str] = set()
    skipped_baselines = 0
    skipped_duplicates = 0

    if PIVOT_DIR.is_dir():
        session_dirs = sorted(
            [p for p in PIVOT_DIR.iterdir() if p.is_dir()],
            key=lambda p: p.name,
            reverse=True,
        )
    else:
        session_dirs = []

    for session_dir in session_dirs:
        session_json_path = session_dir / "session.json"
        if not session_json_path.is_file():
            continue

        try:
            data = json.loads(session_json_path.read_text(encoding="utf-8"))
        except Exception as exc:
            print(f"[warn] Skipping invalid JSON {session_json_path}: {exc}", file=sys.stderr)
            continue

        session_id = str(data.get("id") or session_dir.name)
        session_title = clean_session_title(str(data.get("title") or session_id))
        settings = data.get("settings") if isinstance(data.get("settings"), dict) else {}
        raw_items = data.get("items") if isinstance(data.get("items"), list) else []
        queue_mode = detect_queue_mode(settings, raw_items)
        base_prompt = str(settings.get("basePrompt") or "")
        session_seed = settings.get("seed")

        matched_master = match_master_for_session(masters, session_id, base_prompt, session_seed)
        master_id = matched_master["id"] if matched_master else ""
        master_image = matched_master["image"] if matched_master else ""
        master_title = matched_master["title"] if matched_master else ""

        session_items: list[dict[str, Any]] = []
        cover_images: list[str] = []
        session_artists: list[str] = []
        session_artists_seen: set[str] = set()

        for idx, raw_item in enumerate(raw_items):
            if not isinstance(raw_item, dict):
                continue
            status = str(raw_item.get("status") or "done")
            if status != "done":
                continue

            kind = str(raw_item.get("kind") or "artist")
            # Session baselines are never imported into tiles (master/ holds the style-less reference)
            if kind == "baseline":
                skipped_baselines += 1
                continue

            img_path = resolve_image_path(session_dir, raw_item)
            if img_path is None:
                continue

            raw_blend_axes = raw_item.get("blendAxes") if isinstance(raw_item.get("blendAxes"), list) else []
            dedup_key = exact_prompt_key(raw_item, raw_blend_axes)
            if dedup_key:
                if dedup_key in seen_prompts:
                    skipped_duplicates += 1
                    continue
                seen_prompts.add(dedup_key)

            rel_image = img_path.relative_to(ROOT_DIR).as_posix()
            artist_tags = extract_artist_tags(raw_item, settings)
            primary_tag = artist_tags[0] if artist_tags else ""

            direct_tags = AT_TAG_RE.findall(str(raw_item.get("artistTag") or ""))
            lookup_tag = (direct_tags[0] if direct_tags else primary_tag).lower()
            cat_info = catalog.get(lookup_tag) if lookup_tag else None

            blend_axes_clean: list[dict[str, Any]] = []
            for ax in raw_blend_axes:
                if isinstance(ax, dict) and ax.get("tag"):
                    blend_axes_clean.append(
                        {
                            "tag": normalize_artist_tag(str(ax["tag"])),
                            "percent": int(round(float(ax.get("percent") or 0))),
                        }
                    )

            item_record: dict[str, Any] = {
                "uid": f"{session_id}__{raw_item.get('id') or f'idx_{idx:03d}'}",
                "id": str(raw_item.get("id") or f"item_{idx:03d}"),
                "order": idx,
                "sessionId": session_id,
                "sessionTitle": session_title,
                "queueMode": queue_mode,
                "kind": kind,
                "label": str(raw_item.get("label") or primary_tag or img_path.stem),
                "artistTag": str(raw_item.get("artistTag") or ""),
                "primaryArtist": primary_tag,
                "artistTags": artist_tags,
                "pivotAnchorTag": str(
                    raw_item.get("pivotAnchorTag") or settings.get("pivotAnchorTag") or ""
                ),
                "blendAxes": blend_axes_clean,
                "image": rel_image,
                "filename": img_path.name,
                "seed": raw_item.get("seed") if raw_item.get("seed") is not None else session_seed,
                "width": int(settings.get("width") or 768),
                "height": int(settings.get("height") or 1024),
                "steps": settings.get("steps"),
                "cfg": settings.get("cfg"),
                "resolvedPrompt": synthesize_blend_prompt(
                    str(raw_item.get("resolvedPrompt") or ""),
                    blend_axes_clean,
                ),
                # Linked style-less master baseline
                "masterId": master_id,
                "masterImage": master_image,
                "masterTitle": master_title,
                # Objective catalog style facets
                "coloring": cat_info["coloring"] if cat_info else "",
                "lineart": cat_info["lineart"] if cat_info else "",
                "tone": cat_info["tone"] if cat_info else "",
                "catalogDisplayName": cat_info["displayName"] if cat_info else "",
            }

            if len(cover_images) < 4:
                cover_images.append(rel_image)

            for t in artist_tags:
                tk = t.lower()
                if tk not in session_artists_seen:
                    session_artists_seen.add(tk)
                    session_artists.append(t)
                st = artist_stats.setdefault(
                    tk,
                    {
                        "tag": t,
                        "count": 0,
                        "sessions": set(),
                        "sampleImage": rel_image,
                    },
                )
                st["count"] += 1
                st["sessions"].add(session_id)
                if not st["sampleImage"]:
                    st["sampleImage"] = rel_image

            session_items.append(item_record)

        if not session_items:
            continue

        if master_id:
            master_usage[master_id] = master_usage.get(master_id, 0) + len(session_items)

        sessions_out.append(
            {
                "id": session_id,
                "title": session_title,
                "queueMode": queue_mode,
                "pivotAnchorTag": str(settings.get("pivotAnchorTag") or ""),
                "blendAxisTags": list(settings.get("blendAxisTags") or []),
                "seed": session_seed,
                "width": int(settings.get("width") or 768),
                "height": int(settings.get("height") or 1024),
                "steps": settings.get("steps"),
                "cfg": settings.get("cfg"),
                "samplerName": str(settings.get("samplerName") or ""),
                "basePrompt": base_prompt,
                "itemCount": len(session_items),
                "artists": session_artists,
                "coverImages": cover_images,
                "masterId": master_id,
                "masterImage": master_image,
                "masterTitle": master_title,
                "isDemo": session_id.startswith("demo_"),
            }
        )
        items_out.extend(session_items)

    sessions_out.sort(key=lambda s: s["id"], reverse=True)

    masters_out: list[dict[str, Any]] = []
    for m in masters:
        masters_out.append(
            {
                "id": m["id"],
                "title": m["title"],
                "image": m["image"],
                "seed": m["seed"],
                "basePrompt": m["basePrompt"],
                "tileCount": master_usage.get(m["id"], 0),
            }
        )

    artists_out: list[dict[str, Any]] = []
    for tk, st in artist_stats.items():
        cat = catalog.get(tk)
        artists_out.append(
            {
                "tag": st["tag"],
                "displayName": cat["displayName"] if cat else st["tag"],
                "coloring": cat["coloring"] if cat else "",
                "lineart": cat["lineart"] if cat else "",
                "tone": cat["tone"] if cat else "",
                "count": st["count"],
                "sessionCount": len(st["sessions"]),
                "sampleImage": st["sampleImage"],
            }
        )
    artists_out.sort(key=lambda a: (-a["count"], a["tag"].lower()))

    manifest = {
        "schemaVersion": 2,
        "stats": {
            "sessionCount": len(sessions_out),
            "itemCount": len(items_out),
            "artistCount": len(artists_out),
            "masterCount": len(masters_out),
        },
        "masters": masters_out,
        "sessions": sessions_out,
        "artists": artists_out,
        "items": items_out,
    }
    report = {
        "skipped_baselines": skipped_baselines,
        "skipped_duplicates": skipped_duplicates,
    }
    return manifest, report


def main() -> int:
    manifest, report = build_manifest()
    json_text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    MANIFEST_JSON_PATH.write_text(json_text, encoding="utf-8")
    MANIFEST_JS_PATH.write_text(
        "// Auto-generated by scripts/build_manifest.py (fallback for local file:// preview)\n"
        f"window.__ANPIVOT_MANIFEST__ = {json_text.strip()};\n",
        encoding="utf-8",
    )
    st = manifest["stats"]
    print(
        f"Built manifest: {st['sessionCount']} sessions, "
        f"{st['itemCount']} tiles, {st['artistCount']} artists, "
        f"{st['masterCount']} masters "
        f"(excluded: {report['skipped_baselines']} baselines, {report['skipped_duplicates']} duplicate prompts)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
