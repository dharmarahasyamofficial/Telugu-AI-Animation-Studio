
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

const CHARACTER_SCHEMA = {
  type: "object",
  properties: {
    characters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          character_id: { type: "string" },
          name: { type: "string" },
          role: { type: "string" },
          gender: {
            type: "string",
            enum: ["male", "female", "unknown"]
          },
          voice_gender: {
            type: "string",
            enum: ["male", "female", "undetermined"]
          },
          description: { type: "string" },
          evidence: { type: "string" }
        },
        required: [
          "character_id",
          "name",
          "role",
          "gender",
          "voice_gender",
          "description",
          "evidence"
        ]
      }
    }
  },
  required: ["characters"]
};

export async function detectCharacters(story, env) {
  if (!story || !story.trim()) {
    throw new Error("Story cannot be empty.");
  }

  if (!env?.AI) {
    throw new Error("Workers AI binding is missing.");
  }

  const result = await env.AI.run(MODEL, {
    messages: [
      {
        role: "system",
        content: `
You are a careful story character extraction system.

Read the user's story and identify every distinct character.

Rules:
1. Include characters explicitly present in the story.
2. Do not invent characters.
3. Preserve each character's original name exactly.
4. Identify aliases when they clearly refer to the same person.
5. Do not treat locations or objects as characters.
6. Do not assume gender when it is unclear.
7. Use English for role and description.
8. Include a short evidence excerpt from the story.
9. Assign unique IDs: CHAR-001, CHAR-002, etc.
10. Return only the requested JSON structure.
        `
      },
      {
        role: "user",
        content: `Extract the characters from this story:\n\n${story}`
      }
    ],
    response_format: {
      type: "json_schema",
      json_schema: CHARACTER_SCHEMA
    },
    temperature: 0,
    max_tokens: 2500
  });

  let data = result.response;

  if (typeof data === "string") {
    data = JSON.parse(data);
  }

  if (!data || !Array.isArray(data.characters)) {
    throw new Error("Invalid character extraction response.");
  }

  const ids = new Set();

  for (const character of data.characters) {
    if (
      !character.character_id ||
      !character.name ||
      !character.role ||
      ids.has(character.character_id)
    ) {
      throw new Error("Invalid or duplicate character record.");
    }

    ids.add(character.character_id);
  }

  return data.characters;
}
