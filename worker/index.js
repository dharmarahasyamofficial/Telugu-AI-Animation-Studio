// Telugu AI Animation Studio — Worker v2.1 (rule-based parser, no AI)

const CHAR_KEYS = ["gender", "role", "relationship", "body", "dress", "appearance", "voice"];
const SCENE_KEYS = ["background", "environment", "camera", "characters", "dialogues", "narration"];
const DEFAULT_STYLE = "Cinematic 3D animation, warm lighting, smooth camera movement";

const USAGE =
  "⚠️ Send /create with these sections, each header on its own line:\n\n" +
  "STORY:\n...\n\nCHARACTER DETAILS:\nరాముడు: description\n\n" +
  "SCENE DETAILS:\nScene 1: background description\nరాముడు: dialogue\n\n" +
  "VIDEO PROMPT: (optional)";

function splitSections(text) {
  const body = text.replace(/\r/g, "").replace(/^\s*\/create(@\w+)?/i, "");
  const re = /^[ \t]*(STORY|CHARACTER DETAILS|SCENE DETAILS|VIDEO PROMPT)[ \t]*:/gim;
  const marks = [];
  let m;
  while ((m = re.exec(body)) !== null) {
    marks.push({ name: m[1].toUpperCase(), start: m.index, end: m.index + m[0].length });
  }
  const out = {};
  marks.forEach((mark, i) => {
    const next = i + 1 < marks.length ? marks[i + 1].start : body.length;
    out[mark.name] = body.slice(mark.end, next).trim();
  });
  return out;
}

function inferGender(name, text, explicit) {
  const g = (explicit || "").toLowerCase();
  if (g.startsWith("m")) return "male";
  if (g.startsWith("f")) return "female";
  if (/చీర|saree|sari|princess|queen|యువరాణి|రాణి|female/i.test(text)) return "female";
  if (/డు$/.test(name)) return "male";
  return "unknown";
}

function parseCharacters(text) {
  const raw = [];
  let cur = null;
  for (const line0 of text.split("\n")) {
    const line = line0.trim();
    if (!line) continue;
    const m = line.match(/^([^:]+?)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    const value = m[2].trim();
    if (CHAR_KEYS.includes(key) && cur) {
      cur[key] = value;
    } else {
      cur = { name: m[1].trim(), free: value };
      raw.push(cur);
    }
  }
  return raw.map((c, i) => {
    const all = [c.name, c.role, c.voice, c.free].join(" ");
    const isNarrator = /కథకుడు|narrator|నేపథ్య స్వరం/i.test(all);
    return {
      character_id: "CHAR-" + String(i + 1).padStart(3, "0"),
      name: c.name,
      gender: inferGender(c.name, all, c.gender),
      role: c.role || (isNarrator ? "Narrator" : ""),
      relationship: c.relationship || "",
      body: c.body || "",
      dress: c.dress || "",
      appearance: c.appearance || "",
      voice: c.voice || "",
      description: c.free || "",
      is_narrator: isNarrator
    };
  });
}

function parseScenes(text, characters) {
  const byName = new Map(characters.map(c => [c.name, c]));
  const scenes = [];
  let scene = null;
  let mode = null;
  for (const line0 of text.split("\n")) {
    const line = line0.trim();
    if (!line) continue;
    const sm = line.match(/^scene\s*(\d+)\s*:?\s*(.*)$/i);
    if (sm) {
      scene = {
        number: parseInt(sm[1], 10),
        background: sm[2].trim(),
        environment: "",
        characters: [],
        camera: "",
        dialogues: []
      };
      scenes.push(scene);
      mode = null;
      continue;
    }
    if (!scene) continue;
    const m = line.match(/^([^:]+?)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    const speaker = m[1].trim();
    const value = m[2].trim();
    if (SCENE_KEYS.includes(key)) {
      if (key === "characters") {
        scene.characters = value.split(/\s+and\s+|,|మరియు/i).map(s => s.trim()).filter(Boolean);
      } else if (key === "dialogues") {
        mode = "dialogue";
      } else if (key === "narration") {
        mode = "narration";
      } else {
        scene[key] = value;
      }
    } else if (value) {
      const ch = byName.get(speaker);
      const type = ch && ch.is_narrator ? "narration" : (mode || "dialogue");
      scene.dialogues.push({ speaker, text: value, type });
    }
  }
  for (const s of scenes) {
    if (!s.characters.length) {
      const set = new Set();
      for (const d of s.dialogues) {
        const ch = byName.get(d.speaker);
        if (ch && !ch.is_narrator) set.add(d.speaker);
      }
      s.characters = [...set];
    }
  }
  return scenes;
}

function validateProject(characters, scenes) {
  const errors = [];
  if (!characters.length) errors.push("No characters found in CHARACTER DETAILS.");
  if (!scenes.length) errors.push("No scenes found in SCENE DETAILS (use 'Scene 1:').");
  const names = new Set(characters.map(c => c.name));
  const seen = new Set();
  for (const c of characters) {
    if (seen.has(c.name)) errors.push("Duplicate character: " + c.name);
    seen.add(c.name);
  }
  for (const s of scenes) {
    if (!s.background) errors.push("Scene " + s.number + ": background missing.");
    if (!s.dialogues.length) errors.push("Scene " + s.number + ": no dialogues or narration.");
    for (const n of s.characters) {
      if (!names.has(n)) errors.push("Scene " + s.number + ": unknown character " + n);
    }
    for (const d of s.dialogues) {
      if (!names.has(d.speaker)) {
        errors.push("Scene " + s.number + ": unknown speaker " + d.speaker);
      }
    }
  }
  return errors;
}

async function sendMessage(env, chatId, text) {
  return fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) })
  });
}

async function handleCreate(text, message, env) {
  const sec = splitSections(text);
  const story = sec["STORY"] || "";
  const characterDetails = sec["CHARACTER DETAILS"] || "";
  const sceneDetails = sec["SCENE DETAILS"] || "";
  const videoPrompt = sec["VIDEO PROMPT"] || DEFAULT_STYLE;

  const missing = [];
  if (!story) missing.push("STORY");
  if (!characterDetails) missing.push("CHARACTER DETAILS");
  if (!sceneDetails) missing.push("SCENE DETAILS");
  if (missing.length) {
    return "⚠️ Missing section(s): " + missing.join(", ") + "\n\n" + USAGE;
  }

  const characters = parseCharacters(characterDetails);
  const scenes = parseScenes(sceneDetails, characters);
  const errors = validateProject(characters, scenes);
  if (errors.length) {
    return "❌ Please fix these problems and send /create again:\n\n• " +
      errors.slice(0, 12).join("\n• ");
  }

  const project = {
    story,
    video_prompt: videoPrompt,
    language: "Telugu",
    subtitles: "English",
    characters,
    scenes
  };

  let projectId;
  try {
    const saved = await env.DB.prepare(`
      INSERT INTO projects (
        telegram_chat_id, telegram_user_id, story, video_prompt,
        language, subtitles, status,
        character_details, scene_details, project_json
      ) VALUES (?, ?, ?, ?, 'Telugu', 'English', 'parsed', ?, ?, ?)
    `).bind(
      String(message.chat.id),
      message.from?.id ? String(message.from.id) : null,
      story,
      videoPrompt,
      characterDetails,
      sceneDetails,
      JSON.stringify(project)
    ).run();
    projectId = saved.meta?.last_row_id;
    if (!projectId) throw new Error("No project ID returned.");

    for (const c of characters) {
      await env.DB.prepare(`
        INSERT INTO project_characters (
          project_id, character_id, name, role, gender,
          voice_gender, description, evidence
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        projectId,
        c.character_id,
        c.name,
        c.role,
        c.gender,
        c.gender === "unknown" ? "undetermined" : c.gender,
        [c.description, c.body, c.dress, c.appearance].filter(Boolean).join(" | "),
        "user-supplied"
      ).run();
    }
  } catch (error) {
    console.error("D1 save failed:", error);
    return "❌ Your project could not be saved: " + String(error.message || error).slice(0, 200);
  }

  const dialogueCount = scenes.reduce((n, s) => n + s.dialogues.length, 0);
  const charList = characters
    .map(c => "• " + c.name + " [" + c.gender + "]" + (c.is_narrator ? " (narrator)" : ""))
    .join("\n");
  const sceneList = scenes
    .map(s => "• Scene " + s.number + ": " + s.dialogues.length + " lines")
    .join("\n");

  return (
    "✅ Project saved and validated!\n\n" +
    "🎬 Project ID: " + projectId + "\n" +
    "👥 Characters: " + characters.length + "\n" + charList + "\n" +
    "🎞 Scenes: " + scenes.length + "\n" + sceneList + "\n" +
    "💬 Dialogue lines: " + dialogueCount + "\n\n" +
    "📌 Status: parsed\n" +
    "🎬 Next stage: video rendering (not connected yet)."
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return new Response("Telugu AI Animation Studio is running! (v2.1)");
    }

    if (request.method === "POST" && url.pathname === "/setup") {
      if (request.headers.get("X-Setup-Secret") !== env.TELEGRAM_WEBHOOK_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }
      const response = await fetch(
        "https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/setWebhook",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: url.origin + "/webhook",
            secret_token: env.TELEGRAM_WEBHOOK_SECRET,
            allowed_updates: ["message"]
          })
        }
      );
      return new Response(await response.text(), {
        headers: { "Content-Type": "application/json" }
      });
    }

    if (request.method !== "POST" || url.pathname !== "/webhook") {
      return new Response("Not found", { status: 404 });
    }

    if (
      request.headers.get("X-Telegram-Bot-Api-Secret-Token") !==
      env.TELEGRAM_WEBHOOK_SECRET
    ) {
      return new Response("Unauthorized", { status: 401 });
    }

    try {
      const update = await request.json();
      const message = update.message;
      if (!message?.chat) return new Response("OK");

      const text = message.text || "";
      const command = text.trim().split(/\s+/)[0].split("@")[0];
      let reply;

      if (command === "/start") {
        reply =
          "Welcome to Telugu AI Animation Studio! 🎬\n\n" +
          "Send STORY, CHARACTER DETAILS and SCENE DETAILS using /create.";
      } else if (command === "/create") {
        reply = await handleCreate(text, message, env);
      } else {
        reply = "🎬 Use /create to submit your project.";
      }

      const tg = await sendMessage(env, message.chat.id, reply);
      return new Response(tg.ok ? "OK" : "Telegram delivery failed", {
        status: tg.ok ? 200 : 502
      });
    } catch (error) {
      console.error("Webhook error:", error);
      return new Response("Invalid request", { status: 400 });
    }
  }
};
