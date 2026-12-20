// Telugu AI Animation Studio — Worker v2.3 (generic rule-based parser, no AI)

const CHAR_KEYS = [
  "gender", "role", "relationship", "body", "dress", "appearance", "voice",
  "age", "personality", "species", "type", "hair", "face", "accessories",
  "traits", "clothing", "outfit"
];
const CHAR_KEY_ALIAS = { clothing: "dress", outfit: "dress" };

const SCENE_NOTE_KEYS = [
  "action", "actions", "mood", "emotion", "expression", "lighting", "weather",
  "time", "music", "sound", "sfx", "effects", "props", "duration",
  "transition", "notes", "note", "description", "style", "title", "shot"
];
const BACKGROUND_KEYS = ["background", "setting", "location", "place"];
const NARRATOR_KEYS = ["narration", "narrator"];
const NARRATOR_WORDS = ["కథకుడు", "వ్యాఖ్యాత", "narrator", "narration", "నేపథ్య స్వరం"];

const DEFAULT_STYLE = "Cinematic 3D animation, warm lighting, smooth camera movement";

const USAGE =
  "⚠️ Send /create with these sections, each header on its own line:\n\n" +
  "STORY:\n...\n\n" +
  "CHARACTER DETAILS:\nName: description\n\n" +
  "SCENE DETAILS:\nScene 1:\nBackground: ...\nAction: ...\n" +
  "Narration: ...\nDialogue:\nName: dialogue\n\n" +
  "VIDEO PROMPT: (optional)";

const SECTION_ALIASES = {
  "STORY": "STORY",
  "CHARACTER DETAILS": "CHARACTER DETAILS",
  "CHARACTERS": "CHARACTER DETAILS",
  "SCENE DETAILS": "SCENE DETAILS",
  "SCENES": "SCENE DETAILS",
  "VIDEO PROMPT": "VIDEO PROMPT"
};

function splitSections(text) {
  const body = text.replace(/\r/g, "").replace(/^\s*\/create(@\w+)?/i, "");
  const re = /^[ \t]*(STORY|CHARACTER DETAILS|CHARACTERS|SCENE DETAILS|SCENES|VIDEO PROMPT)[ \t]*:/gim;
  const marks = [];
  let m;
  while ((m = re.exec(body)) !== null) {
    marks.push({
      name: SECTION_ALIASES[m[1].toUpperCase()],
      start: m.index,
      end: m.index + m[0].length
    });
  }
  const out = {};
  marks.forEach((mark, i) => {
    const next = i + 1 < marks.length ? marks[i + 1].start : body.length;
    const chunk = body.slice(mark.end, next).trim();
    out[mark.name] = out[mark.name] ? out[mark.name] + "\n" + chunk : chunk;
  });
  return out;
}

function parseSettings(videoPrompt) {
  const pick = re => {
    const m = videoPrompt.match(re);
    return m ? m[1].trim() : "";
  };
  return {
    language: pick(/^\s*voice\s*:\s*(.+)$/im) || "Telugu",
    subtitles: pick(/^\s*subtitles?\s*:\s*(.+)$/im) || "English",
    aspect_ratio: pick(/^\s*aspect\s*ratio\s*:\s*(.+)$/im) || "16:9"
  };
}

// Whole-word match for Telugu words (JS \b does not work with Telugu script).
function hasWord(text, words) {
  const re = new RegExp("(?:^|[\\s,.;:()\\-])(?:" + words.join("|") + ")(?=$|[\\s,.;:()\\-])", "i");
  return re.test(text);
}

function inferGender(name, text, explicit) {
  const g = (explicit || "").toLowerCase().trim();
  if (g.startsWith("f") || g.startsWith("ఆడ") || g.startsWith("స్త్రీ")) return "female";
  if (g.startsWith("m") || g.startsWith("మగ") || g.startsWith("పురుష")) return "male";

  const femaleTelugu = ["ఆడ", "ఆమె", "స్త్రీ", "అమ్మాయి", "యువరాణి", "రాణి", "తల్లి", "అమ్మ", "చెల్లి", "అక్క", "భార్య", "ఆడది"];
  const maleTelugu = ["మగ", "అతడు", "అతను", "పురుషుడు", "అబ్బాయి", "యువరాజు", "రాజు", "తండ్రి", "నాన్న", "అన్న", "తమ్ముడు", "భర్త", "మగవాడు"];

  if (hasWord(text, femaleTelugu)) return "female";
  if (hasWord(text, maleTelugu)) return "male";
  if (/చీర|\bfemale\b|woman|\bgirl\b|\bshe\b|queen|princess|mother|lady|saree|sari/i.test(text)) return "female";
  if (/\bmale\b|\bman\b|\bboy\b|\bhe\b|\bking\b|prince|father/i.test(text)) return "male";
  if (/డు$/.test(name)) return "male";
  return "unknown";
}

function parseCharacters(text) {
  const raw = [];
  let cur = null;
  for (const line0 of text.split("\n")) {
    const line = line0.trim();
    if (!line) continue;
    const m = line.match(/^([^:：]+?)\s*[:：]\s*(.*)$/);
    if (!m) {
      if (cur) cur.free = (cur.free ? cur.free + " " : "") + line;
      continue;
    }
    const key = m[1].trim().toLowerCase();
    const value = m[2].trim();
    if (CHAR_KEYS.includes(key) && cur) {
      cur[CHAR_KEY_ALIAS[key] || key] = value;
    } else {
      cur = { name: m[1].trim(), free: value };
      raw.push(cur);
    }
  }
  return raw.map((c, i) => {
    const all = [c.name, c.role, c.voice, c.free, c.appearance, c.dress, c.body].join(" ");
    const isNarrator = NARRATOR_WORDS.some(w => all.toLowerCase().includes(w.toLowerCase()));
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
      age: c.age || "",
      species: c.species || c.type || "",
      description: c.free || "",
      is_narrator: isNarrator
    };
  });
}

// Name matching that tolerates Telugu inflections (e.g. సీతతో -> సీత).
function stemOf(name) {
  const n = name.trim();
  if (/(డు|లు|ము)$/.test(n) && n.length > 4) return n.slice(0, -2);
  return n;
}

function resolveName(token, characters) {
  const t = token.trim();
  if (!t) return null;
  const exact = characters.find(c => c.name === t || c.name.toLowerCase() === t.toLowerCase());
  if (exact) return exact;
  for (const c of characters) {
    const stem = stemOf(c.name);
    if (stem.length >= 2 && t.toLowerCase().startsWith(stem.toLowerCase())) return c;
  }
  return null;
}

function mentionedCharacters(text, characters) {
  const lower = text.toLowerCase();
  return characters.filter(c => {
    if (c.is_narrator) return false;
    const stem = stemOf(c.name).toLowerCase();
    return stem.length >= 2 && lower.includes(stem);
  });
}

function parseScenes(text, characters, narratorName) {
  const scenes = [];
  let scene = null;
  let mode = null;
  let usesNarration = false;

  const newScene = (num, title) => ({
    number: num,
    title: title || "",
    background: "",
    environment: "",
    action: "",
    description: "",
    camera: "",
    characters: [],
    dialogues: [],
    notes: {},
    unknown_speakers: [],
    unknown_characters: []
  });

  function addNarration(value) {
    usesNarration = true;
    scene.dialogues.push({ speaker: narratorName, text: value, type: "narration" });
  }

  function processLine(line) {
    const m = line.match(/^([^:：]+?)\s*[:：]\s*(.*)$/);
    if (!m) {
      scene.description = (scene.description ? scene.description + " " : "") + line;
      return;
    }
    const rawKey = m[1].trim();
    const key = rawKey.toLowerCase();
    const value = m[2].trim();

    if (BACKGROUND_KEYS.includes(key)) { scene.background = value; mode = null; return; }
    if (key === "environment") { scene.environment = value; mode = null; return; }
    if (key === "camera") { scene.camera = value; mode = null; return; }
    if (key === "characters") {
      const names = value.split(/\s+and\s+|,|మరియు|&/i).map(s => s.trim()).filter(Boolean);
      for (const n of names) {
        const ch = resolveName(n, characters);
        if (ch) { if (!scene.characters.includes(ch.name)) scene.characters.push(ch.name); }
        else scene.unknown_characters.push(n);
      }
      mode = null;
      return;
    }
    if (key === "dialogue" || key === "dialogues") {
      mode = "dialogue";
      if (value) processLine(value);
      return;
    }
    if (NARRATOR_KEYS.includes(key)) {
      if (value) addNarration(value);
      mode = "narration";
      return;
    }

    // A defined character speaking.
    const ch = resolveName(rawKey, characters);
    if (ch && value) {
      if (ch.is_narrator) addNarration(value);
      else scene.dialogues.push({ speaker: ch.name, text: value, type: "dialogue" });
      return;
    }
    // Narrator word without a defined narrator character.
    if (NARRATOR_WORDS.some(w => w.toLowerCase() === key) && value) {
      addNarration(value);
      return;
    }
    if (SCENE_NOTE_KEYS.includes(key)) {
      if (key === "action" || key === "actions") {
        scene.action = scene.action ? scene.action + " " + value : value;
      } else if (key === "description") {
        scene.description = scene.description ? scene.description + " " + value : value;
      } else if (key === "title") {
        scene.title = value;
      } else {
        scene.notes[key] = value;
      }
      return;
    }
    if (!value) return;

    // Unknown label: speaker typo inside a dialogue block or a non-Latin label.
    const isLatin = /^[\x00-\x7F]+$/.test(rawKey);
    if (mode || !isLatin) {
      scene.unknown_speakers.push(rawKey);
    } else {
      scene.notes[key] = value;
    }
  }

  for (const line0 of text.split("\n")) {
    const line = line0.trim();
    if (!line) continue;
    const sm = line.match(/^(?:scene|దృశ్యం|సీన్)\s*(\d+)\s*[:\-–.]?\s*(.*)$/i);
    if (sm) {
      scene = newScene(parseInt(sm[1], 10), "");
      scenes.push(scene);
      mode = null;
      if (sm[2].trim()) processLine(sm[2].trim());
      continue;
    }
    if (!scene) continue;
    processLine(line);
  }

  for (const s of scenes) {
    if (!s.characters.length) {
      const found = new Set();
      for (const d of s.dialogues) {
        const ch = characters.find(c => c.name === d.speaker);
        if (ch && !ch.is_narrator) found.add(ch.name);
      }
      const context = [s.background, s.environment, s.action, s.description, s.title].join(" ");
      for (const ch of mentionedCharacters(context, characters)) found.add(ch.name);
      s.characters = characters.filter(c => found.has(c.name)).map(c => c.name);
    }
    s.background_source = s.background ? "user" : "inferred";
    if (!s.background) {
      s.background = s.environment || s.description || s.action || "";
    }
  }
  return { scenes, usesNarration };
}

function validateProject(characters, scenes) {
  const errors = [];
  const warnings = [];
  if (!characters.length) errors.push("No characters found in CHARACTER DETAILS.");
  if (!scenes.length) errors.push("No scenes found in SCENE DETAILS (start each with 'Scene 1:').");
  const seen = new Set();
  for (const c of characters) {
    if (seen.has(c.name)) errors.push("Duplicate character: " + c.name);
    seen.add(c.name);
    if (c.gender === "unknown" && !c.is_narrator) {
      warnings.push("Gender unknown for " + c.name + " (add 'Gender: Male/Female' to choose the voice).");
    }
  }
  for (const s of scenes) {
    const label = "Scene " + s.number;
    if (!s.background && !s.action && !s.dialogues.length) {
      errors.push(label + ": empty. Add a background, action or dialogue.");
    }
    for (const n of s.unknown_speakers) errors.push(label + ": unknown speaker " + n);
    for (const n of s.unknown_characters) errors.push(label + ": unknown character " + n);
    if (s.background_source === "inferred" && s.background) {
      warnings.push(label + ": no Background given, using the scene description.");
    }
    if (!s.dialogues.length) warnings.push(label + ": no dialogue or narration (silent scene).");
  }
  return { errors, warnings };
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
  const settings = parseSettings(videoPrompt);

  const missing = [];
  if (!story) missing.push("STORY");
  if (!characterDetails) missing.push("CHARACTER DETAILS");
  if (!sceneDetails) missing.push("SCENE DETAILS");
  if (missing.length) {
    return "⚠️ Missing section(s): " + missing.join(", ") + "\n\n" + USAGE;
  }

  let characters = parseCharacters(characterDetails);
  const definedNarrator = characters.find(c => c.is_narrator);
  const narratorName = definedNarrator ? definedNarrator.name : "Narrator";

  const { scenes, usesNarration } = parseScenes(sceneDetails, characters, narratorName);

  if (usesNarration && !definedNarrator) {
    characters.push({
      character_id: "CHAR-" + String(characters.length + 1).padStart(3, "0"),
      name: "Narrator",
      gender: "male",
      role: "Narrator",
      relationship: "",
      body: "", dress: "", appearance: "",
      voice: "Neutral narrator voice",
      age: "", species: "",
      description: "Automatic narrator (voice-over only)",
      is_narrator: true
    });
  }

  const { errors, warnings } = validateProject(characters, scenes);
  if (errors.length) {
    return "❌ Please fix these problems and send /create again:\n\n• " +
      errors.slice(0, 12).join("\n• ");
  }

  const project = {
    story,
    video_prompt: videoPrompt,
    language: settings.language,
    subtitles: settings.subtitles,
    aspect_ratio: settings.aspect_ratio,
    characters,
    scenes: scenes.map(s => {
      const { unknown_speakers, unknown_characters, background_source, ...rest } = s;
      return rest;
    })
  };

  let projectId;
  try {
    const saved = await env.DB.prepare(`
      INSERT INTO projects (
        telegram_chat_id, telegram_user_id, story, video_prompt,
        language, subtitles, status,
        character_details, scene_details, project_json
      ) VALUES (?, ?, ?, ?, ?, ?, 'parsed', ?, ?, ?)
    `).bind(
      String(message.chat.id),
      message.from?.id ? String(message.from.id) : null,
      story,
      videoPrompt,
      settings.language,
      settings.subtitles,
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
    .map(s => "• Scene " + s.number + ": " + s.dialogues.length + " lines, cast: " +
      (s.characters.length ? s.characters.join(", ") : "none"))
    .join("\n");

  return (
    "✅ Project saved and validated!\n\n" +
    "🎬 Project ID: " + projectId + "\n" +
    "👥 Characters: " + characters.length + "\n" + charList + "\n" +
    "🎞 Scenes: " + scenes.length + "\n" + sceneList + "\n" +
    "💬 Lines: " + dialogueCount + "\n" +
    "🎙 Voice: " + settings.language + " | 💬 Subtitles: " + settings.subtitles +
    " | 📐 " + settings.aspect_ratio + "\n" +
    (warnings.length ? "\n⚠️ Notes:\n• " + warnings.slice(0, 6).join("\n• ") + "\n" : "") +
    "\n📌 Status: parsed\n" +
    "🎬 Next stage: video rendering (not connected yet)."
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return new Response("Telugu AI Animation Studio is running! (v2.3)");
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
