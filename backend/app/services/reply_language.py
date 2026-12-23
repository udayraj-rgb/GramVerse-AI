"""The latest question sets the response language, independently of previous turns."""
import json
import re
from pathlib import Path

_RULES = [(language, re.compile(pattern, re.ASCII)) for language, pattern in
          json.loads(Path(__file__).with_name("reply_languages.json").read_text(encoding="utf-8"))]


def reply_language(message):
    text = message.strip().lower()
    return next((lang for lang, pattern in _RULES if pattern.search(text)), None)


def language_instruction(message):
    language = reply_language(message)
    if language == "hinglish":
        return ("Answer this turn ONLY in conversational Hinglish, Hindi written with English letters. "
                "Use Roman script throughout, including names. Never use Devanagari or English-only prose. "
                "Example style: Aapke gaon mein paanch gharon ka survey hua hai.")
    if language == "hi":
        return "Answer this turn in Hindi using Devanagari script only. Use natural Hindi, not Roman Hindi or Hinglish. Transliterate names."
    if language == "en":
        return "Answer this turn in English only. Avoid Hindi, Hinglish, and Hindi greetings. Keep proper names."
    return "Use the language of the latest question."
