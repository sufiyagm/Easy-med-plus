#!/usr/bin/env python3
"""Generate resumable, optional speech files for Easy Med+."""

import argparse
import asyncio
import json
import re
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parents[1]
VOICES = {"en": "en-IN-NeerjaNeural", "kn": "kn-IN-SapnaNeural"}
CONCURRENCY = 6
MAX_CHARACTERS = 600


def split_text(text):
    """Split at sentence boundaries, then at spaces for unusually long sentences."""
    sentences = re.split(r"(?<=[.!?।])\s+", " ".join(text.split()))
    parts = []
    current = ""
    for sentence in sentences:
        while len(sentence) > MAX_CHARACTERS:
            split_at = sentence.rfind(" ", 0, MAX_CHARACTERS + 1)
            if split_at < 1:
                split_at = MAX_CHARACTERS
            piece, sentence = sentence[:split_at].strip(), sentence[split_at:].strip()
            if current:
                parts.append(current)
                current = ""
            parts.append(piece)
        if current and len(current) + len(sentence) + 1 > MAX_CHARACTERS:
            parts.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        parts.append(current)
    return parts


def collect_audio_items(language):
    source = json.loads((ROOT / "data" / f"{language}.json").read_text(encoding="utf-8"))
    symptoms = json.loads((ROOT / "data" / "symptoms.json").read_text(encoding="utf-8"))
    items = []
    for category in source["categories"]:
        for index, guide in enumerate(category["guides"]):
            text = f"{guide['title']}. {' '.join(guide['steps'])}"
            items.append(("guides", f"guide_{category['id']}_{index}", text))
    for problem in symptoms["problems"]:
        for question in problem["questions"]:
            key = f"symptom_question_{problem['id']}_{question['id']}"
            items.append(("symptoms", key, source["symptomQuestions"][question["id"]]))
        for level in ("green", "amber", "red"):
            advice = source["symptomAdvice"][problem["id"]][level]
            key = f"symptom_result_{problem['id']}_{level}"
            items.append(("symptoms", key, " ".join(advice["steps"])))
    items.append(("sos", "sos_instructions", " ".join(source["whileWaitSteps"])))
    intro = " ".join(
        value for value in (source.get("smsIntro"), source.get("smsSimulated"), source.get("facilitiesIntro"))
        if value
    )
    if intro:
        items.append(("sos", "sms_help_intro", intro))
    return items


async def generate_one(semaphore, language, key, text, part_index, part_count):
    destination = ROOT / "audio" / language
    destination.mkdir(parents=True, exist_ok=True)
    filename = f"{key}_{part_index}.mp3" if part_count > 1 else f"{key}.mp3"
    target = destination / filename
    label = f"{language} {key}" + (f" part {part_index}/{part_count}" if part_count > 1 else "")
    async with semaphore:
        if target.is_file() and target.stat().st_size > 1024:
            print(f"{label} SKIP", flush=True)
            return True, None
        for attempt in range(1, 4):
            try:
                await asyncio.wait_for(
                    edge_tts.Communicate(text, VOICES[language]).save(str(target)),
                    timeout=30
                )
                if target.is_file() and target.stat().st_size > 1024:
                    print(f"{label} OK", flush=True)
                    return True, None
                raise RuntimeError("generated file is empty or smaller than 1 KB")
            except Exception as error:
                if attempt < 3:
                    await asyncio.sleep(2 ** (attempt - 1))
                else:
                    target.unlink(missing_ok=True)
                    message = f"{label}: {error}"
                    print(f"{label} FAILED ({error})", flush=True)
                    return False, message


def build_manifest():
    files = []
    for language in VOICES:
        folder = ROOT / "audio" / language
        if not folder.exists():
            continue
        expected_names = {}
        for _, key, text in collect_audio_items(language):
            chunks = split_text(text)
            for index in range(1, len(chunks) + 1):
                filename = f"{key}_{index}" if len(chunks) > 1 else key
                expected_names[filename] = (key, index)
        for path in sorted(folder.glob("*.mp3")):
            stem = path.stem
            key, part = expected_names.get(stem, (stem, 1))
            files.append({
                "key": key,
                "lang": language,
                "path": path.relative_to(ROOT).as_posix(),
                "part": part,
                "duration": None
            })
    files.sort(key=lambda item: (item["lang"], item["key"], item["part"]))
    manifest_path = ROOT / "audio" / "manifest.json"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps({"files": files}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return len(files)


async def run(args):
    languages = [args.lang] if args.lang else list(VOICES)
    groups = {args.only} if args.only else {"guides", "symptoms", "sos"}
    tasks = []
    for language in languages:
        for group, key, text in collect_audio_items(language):
            if group not in groups:
                continue
            chunks = split_text(text)
            for index, chunk in enumerate(chunks, 1):
                tasks.append((language, key, chunk, index, len(chunks)))
    if args.limit is not None:
        tasks = tasks[:args.limit]

    semaphore = asyncio.Semaphore(CONCURRENCY)
    total = len(tasks)
    failures = []

    async def run_with_progress(index, task):
        language, key, text, part_index, part_count = task
        succeeded, failure = await generate_one(
            semaphore, language, key, text, part_index, part_count
        )
        print(f"[{index}/{total}] {language} {key}" +
              (f" part {part_index}" if part_count > 1 else "") +
              (" OK" if succeeded else " FAILED"), flush=True)
        return succeeded, failure

    results = await asyncio.gather(
        *(run_with_progress(index, task) for index, task in enumerate(tasks, 1))
    )
    failures = [failure for _, failure in results if failure]
    manifest_count = build_manifest()
    failure_path = ROOT / "tools" / "audio_failed.txt"
    failure_path.write_text("\n".join(failures) + ("\n" if failures else ""), encoding="utf-8")
    successes = len(results) - len(failures)
    print(f"Finished: {successes} succeeded, {len(failures)} failed; "
          f"{manifest_count} audio files listed in audio/manifest.json.")
    if failures:
        print("Failures written to tools/audio_failed.txt")


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lang", choices=sorted(VOICES), help="Generate one language only.")
    parser.add_argument("--only", choices=("guides", "symptoms", "sos"), help="Generate one content group.")
    parser.add_argument("--limit", type=int, help="Generate at most N audio parts.")
    args = parser.parse_args()
    if args.limit is not None and args.limit < 0:
        parser.error("--limit must be zero or greater")
    return args


if __name__ == "__main__":
    asyncio.run(run(parse_args()))
