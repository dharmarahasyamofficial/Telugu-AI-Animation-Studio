
import unittest

from characters.character_detector import detect_characters


class TestCharacterDetector(unittest.TestCase):

    def test_detects_multiple_characters(self):
        story = """
King: Protect the kingdom.
Boy: I will help you.
Queen: Be careful.
King: Thank you, brave boy.
"""

        characters = detect_characters(story)

        self.assertEqual(len(characters), 3)
        self.assertEqual(
            [c["name"] for c in characters],
            ["King", "Boy", "Queen"]
        )

    def test_reuses_character_id(self):
        story = """
King: Welcome.
King: Thank you.
"""

        characters = detect_characters(story)

        self.assertEqual(len(characters), 1)
        self.assertEqual(len(characters[0]["dialogues"]), 2)

    def test_rejects_empty_story(self):
        with self.assertRaises(ValueError):
            detect_characters("")


if __name__ == "__main__":
    unittest.main()
