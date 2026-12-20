
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectCharacters } from "./character_detector.js";

describe("AI character detector", () => {
  it("rejects an empty story", async () => {
    await assert.rejects(
      detectCharacters("", { AI: {} }),
      /Story cannot be empty/
    );
  });

  it("rejects a missing AI binding", async () => {
    await assert.rejects(
      detectCharacters("ఒక రాజు కథ", {}),
      /Workers AI binding is missing/
    );
  });

  it("returns extracted characters from the AI response", async () => {
    const mockEnv = {
      AI: {
        run: async () => ({
          response: {
            characters: [
              {
                character_id: "CHAR-001",
                name: "Rama",
                role: "Prince",
                gender: "male",
                voice_gender: "male",
                description: "A brave prince",
                evidence: "Rama entered the forest."
              }
            ]
          }
        })
      }
    };

    const characters = await detectCharacters(
      "Rama entered the forest.",
      mockEnv
    );

    assert.equal(characters.length, 1);
    assert.equal(characters[0].name, "Rama");
    assert.equal(characters[0].character_id, "CHAR-001");
  });
});
