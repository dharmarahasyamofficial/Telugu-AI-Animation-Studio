
import json


def create_story_prompt(story_idea: str) -> str:
    """Create a structured prompt for Telugu animated story generation."""

    if not story_idea or not story_idea.strip():
        raise ValueError("Please provide a story idea.")

    return f"""
You are a professional Telugu animated-story writer.

Create an original animated story based on this idea:

{story_idea.strip()}

REQUIREMENTS:

1. Support any genre, setting, culture, or type of story.
2. Invent as many characters as the story genuinely needs.
3. Give every character a unique ID and consistent identity.
4. Identify each character's gender, age range, personality,
   appearance, and role.
5. Write all spoken dialogue and narration in natural Telugu.
6. Provide an accurate English translation for every dialogue
   and narration segment.
7. Divide the story into visually interesting scenes.
8. Identify the speaker for every dialogue.
9. Include visual descriptions and character actions.
10. Keep character names and identities consistent throughout.

RETURN ONLY VALID JSON using this structure:

{{
  "title": "Story title",
  "genre": "Story genre",
  "language": "Telugu",
  "subtitle_language": "English",
  "characters": [
    {{
      "id": "character_1",
      "name": "Character name",
      "gender": "male or female or other",
      "age_range": "Age range",
      "personality": [],
      "appearance": "Visual description",
      "role": "Story role"
    }}
  ],
  "scenes": [
    {{
      "scene_id": 1,
      "location": "Scene location",
      "visual_description": "What viewers see",
      "actions": [],
      "dialogues": [
        {{
          "speaker_id": "character_1",
          "telugu_text": "Telugu dialogue",
          "english_subtitle": "English translation"
        }}
      ],
      "narration": {{
        "telugu_text": "",
        "english_subtitle": ""
      }}
    }}
  ]
}}
"""


def validate_story(story: dict) -> bool:
    """Check the basic structure of a generated story."""

    if not isinstance(story, dict):
        return False

    required = [
        "title",
        "genre",
        "characters",
        "scenes",
    ]

    if not all(key in story for key in required):
        return False

    if not isinstance(story["characters"], list):
        return False

    if not isinstance(story["scenes"], list):
        return False

    return True


if __name__ == "__main__":
    prompt = create_story_prompt(
        "A magical forest with three mysterious characters."
    )
    print(prompt)
