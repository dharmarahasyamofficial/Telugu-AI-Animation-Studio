
import re
from typing import Any


def detect_characters(story: str) -> list[dict[str, Any]]:
    """
    Prepare character records from a user-provided story.

    This initial version detects explicitly labelled character
    dialogue. It does not yet understand arbitrary Telugu prose.
    """

    if not story or not story.strip():
        raise ValueError("Story cannot be empty.")

    characters = {}
    pattern = re.compile(
        r"(?m)^\s*([^:\n]{1,60})\s*:\s*(.+)$"
    )

    for match in pattern.finditer(story):
        name = match.group(1).strip()
        dialogue = match.group(2).strip()

        if not name or not dialogue:
            continue

        key = name.casefold()

        if key not in characters:
            characters[key] = {
                "character_id": f"CHAR-{len(characters) + 1:03d}",
                "name": name,
                "dialogues": []
            }

        characters[key]["dialogues"].append(dialogue)

    return list(characters.values())
