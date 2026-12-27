// Scene intelligence: turns scene text into a structured, explainable visual spec.
// Rule-based (no AI, no network). Works in Node and in the browser.
// Every tag it emits must exist in tags.json, so typos fail the test.

const R = (re, tags) => ({ re, tags });
// Telugu words must not start in the middle of another word (e.g. "వనం" inside "రాజభవనం",
// "నది" inside "ఉన్నది"). JS \b does not work for Telugu, so check the previous character instead.
const tel = (te, en) => new RegExp(`(?<![\\u0c15-\\u0c39\\u0c4d])(?:${te})` + (en ? `|${en}` : ""), "i");

// ---------- rules (Telugu + English) ----------
const ENV_RULES = [
  R(tel("అడవి|వనం|చెట్ట|తోట", "forest|woods|\\btrees?\\b|garden"), ["forest", "outdoor"]),
  R(/జంగిల్|jungle|rainforest/i, ["jungle", "outdoor"]),
  R(/ఎడారి|desert|sand dune|ఇసుక/i, ["desert", "outdoor"]),
  R(tel("కొండ|పర్వత", "mountain|\\bhills?\\b|himalaya"), ["mountains", "outdoor"]),
  R(tel("గ్రామం|పల్లె", "village"), ["village", "outdoor"]),
  R(tel("పొలం|వ్యవసాయ|రైతు", "\\bfarm|\\bfields?\\b|paddy|\\bcrops?\\b|agricultur"), ["farmland", "outdoor"]),
  R(/నగరం|పట్టణం|\bcity\b|street|traffic|skyscraper|downtown/i, ["city", "outdoor"]),
  R(/సముద్ర|ocean|\bsea\b|మహాసముద్ర/i, ["ocean", "outdoor"]),
  R(/బీచ్|తీరం|beach|shore/i, ["beach", "outdoor"]),
  R(tel("నది|కాలువ", "\\briver\\b|\\bstream"), ["river", "outdoor"]),
  R(tel("సరస్సు|చెరువు", "\\blake\\b|\\bpond\\b"), ["lake", "outdoor"]),
  R(/జలపాతం|waterfall/i, ["waterfall", "outdoor"]),
  R(tel("ఆలయం|దేవాలయం|గుడి", "temple"), ["temple", "ancient"]),
  R(/రాజభవనం|ప్యాలెస్|palace|రాజసభ|throne/i, ["palace"]),
  R(/కోట(?!ి)|castle|\bfort\b/i, ["castle"]),
  R(tel("గుహ", "\\bcave\\b"), ["cave"]),
  R(/అంతరిక్ష|\bspace\b|planet|galaxy|rocket|spaceship/i, ["space", "futuristic"]),
  R(/ప్రయోగశాల|laborator|\blab\b/i, ["laboratory"]),
  R(/నీటి అడుగు|underwater|coral|submarine/i, ["underwater"]),
  R(tel("ఇల్లు|గది|పాఠశాల", "\\broom\\b|\\bhouse\\b|kitchen|school|\\bhall\\b|office|classroom"), ["indoor"]),
  R(/యుద్ధ|battlefield|\bwar\b|battle/i, ["battlefield", "outdoor"]),
  R(/పరిశ్రమ|factory|industrial|workshop/i, ["industrial"]),
  R(/airport|విమానాశ్రయ/i, ["airport"]),
  R(/railway|train station|రైల్వే|స్టేషన్/i, ["train-station"]),
  R(/\broad\b|highway|రోడ్డు|రహదారి/i, ["road", "outdoor"]),
];
const TIME_RULES = [
  R(/తెల్లవారు|ఉదయం|sunrise|dawn|morning/i, ["sunrise"]),
  R(/సాయంత్రం|సూర్యాస్తమయ|sunset|dusk|evening/i, ["sunset"]),
  R(/రాత్రి|night|midnight|moonlit/i, ["moonlight"]),
  R(/మధ్యాహ్నం|midday|noon|afternoon/i, ["midday"]),
  R(/golden hour|బంగారు వెలుగు/i, ["golden-hour"]),
  R(/blue hour|twilight/i, ["blue-hour"]),
];
const WEATHER_RULES = [
  R(/వర్షం|\brain/i, ["rainy"]),
  R(/monsoon|వానాకాలం/i, ["monsoon"]),
  R(/మంచు కురు|\bsnow/i, ["snowy"]),
  R(/పొగమంచు|\bfog|\bmist/i, ["foggy", "mist"]),
  R(/తుఫాను|storm|thunder|పిడుగు/i, ["stormy", "thunderstorm"]),
  R(/మెరుపు|lightning/i, ["lightning"]),
  R(tel("గాలి", "\\bwind"), ["windy"]),
  R(/ఎండ|heat|scorching|ఎండిపోయిన|\bdry\b/i, ["heat-haze", "dry"]),
  R(/మేఘ|cloudy|overcast/i, ["cloudy"]),
];
const EFFECT_RULES = [
  R(tel("అగ్ని|మంట(?!పం)", "\\bfire\\b|campfire|bonfire|torch"), ["fire", "firelight", "sparks", "embers"]),
  R(/కొవ్వొత్తి|candle|దీపం|\bdiya\b/i, ["candlelight"]),
  R(tel("పొగ(?!మంచు|డ)", "smoke"), ["smoke"]),
  R(/దుమ్ము|\bdust\b/i, ["dusty", "dust-cloud"]),
];
const MOTION_RULES = [
  R(tel("నడ(?!ుము)", "\\bwalk|stroll|march"), ["natural-walk"]),
  R(/పరుగ|పరిగె|\brun|chase|sprint/i, ["run"]),
  R(/దూక|\bjump|leap/i, ["jump"]),
  R(/కూర్చ|\bsit/i, ["sit"]),
  R(/పోరాట|\bfight|battle|duel/i, ["fight"]),
];
const PERIOD_RULES = [
  R(/పురాణ|mytholog|\bepic\b/i, ["mythological"]),
  R(/ప్రాచీన|ancient|stone age/i, ["ancient"]),
  R(/మధ్యయుగ|medieval/i, ["medieval"]),
  R(/వలస|colonial|british raj/i, ["colonial"]),
  R(/భవిష్య|futur|robot|రోబో|cyber/i, ["near-future"]),
  R(/ఆధునిక|\bmodern\b|smartphone|laptop/i, ["contemporary"]),
];
const GENRE_RULES = [
  R(/భయానక|horror|ghost|దెయ్యం|haunted/i, ["horror"]),
  R(/రహస్య|mystery|detective|secret/i, ["mystery"]),
  R(/హాస్య|comedy|funny/i, ["comedy"]),
  R(/ప్రేమ|romance|love story/i, ["romance"]),
  R(/సైన్స్|science fiction|sci-fi/i, ["sci-fi"]),
  R(/పిల్లల కథ|children|kids story|fable/i, ["children"]),
];
const EMOTION_RULES = [
  R(/భయ|fear|scary|terrif|afraid|horror/i, ["afraid", "tense"]),
  R(/సంతోష|ఆనంద|happy|joy|cheer|festival|celebrat/i, ["happy", "joyful"]),
  R(/విచార|దుఃఖ|sad|sorrow|grief|death|funeral/i, ["sad", "emotional"]),
  R(/కోపం|angry|anger|rage|furious/i, ["angry", "dramatic"]),
  R(/రహస్య|mysterious|secret|shadow/i, ["mysterious", "suspenseful"]),
  R(/ప్రశాంత|calm|peace|serene/i, ["calm", "peaceful"]),
  R(/ఆశ్చర్య|surpris|astonish|shock/i, ["surprised"]),
  R(/ధైర్య|brave|hero|heroic|courage/i, ["heroic", "determined"]),
];
const DIALOGUE_TAG = { happy: "happy", excited: "excited", sad: "sad", anger: "angry", angry: "angry", fear: "afraid", scared: "afraid", surprise: "surprised", surprised: "surprised" };
const USER_CAMERA = [
  R(/extreme close/i, ["extreme-close-up"]),
  R(/close.?up|క్లోజ్/i, ["close-up"]),
  R(/medium close/i, ["medium-close-up"]),
  R(/extreme wide|long shot/i, ["extreme-wide-shot"]),
  R(/wide|వైడ్/i, ["wide-shot"]),
  R(/medium|మీడియం/i, ["medium-shot"]),
  R(/aerial|drone|ఏరియల్/i, ["aerial"]),
  R(/bird'?s?.?eye|top.?down/i, ["birds-eye"]),
  R(/over.?the.?shoulder|\bots\b/i, ["over-the-shoulder"]),
  R(/\bpov\b|first.?person/i, ["POV"]),
  R(/low.?angle/i, ["low-angle"]),
  R(/high.?angle/i, ["high-angle"]),
  R(/dutch/i, ["dutch-angle"]),
  R(/tracking|follow|ట్రాకింగ్/i, ["tracking", "follow"]),
  R(/dolly.?in|push.?in/i, ["dolly-in", "push-in"]),
  R(/dolly.?out|pull.?out/i, ["dolly-out", "pull-out"]),
  R(/dolly.?zoom/i, ["dolly-zoom"]),
  R(/orbit/i, ["orbit"]),
  R(/\bpan\b/i, ["pan"]),
  R(/\btilt\b/i, ["tilt"]),
  R(/crane/i, ["crane"]),
  R(/handheld/i, ["handheld"]),
  R(/steadicam/i, ["steadicam"]),
  R(/rack.?focus/i, ["rack-focus"]),
  R(/slow.?motion/i, ["slow-motion"]),
  R(/time.?lapse/i, ["time-lapse"]),
  R(/silhouette/i, ["silhouette-shot"]),
  R(/reveal/i, ["cinematic-reveal"]),
];
const LENS = { "extreme-wide-shot": 14, "wide-shot": 24, "establishing-shot": 24, aerial: 24, drone: 24, "birds-eye": 24, POV: 24, "medium-shot": 35, "medium-close-up": 50, "over-the-shoulder": 50, "close-up": 85, "extreme-close-up": 100, macro: 100 };
const SHOT_TAGS = Object.keys(LENS);

// materials suggested by environment (only relevant ones are applied)
const ENV_MATERIALS = {
  forest: ["wood", "leaves", "soil"], jungle: ["wood", "leaves", "soil", "wet"], desert: ["sand", "dusty"],
  mountains: ["stone", "rough"], village: ["soil", "brick", "fabric"], farmland: ["soil", "leaves"],
  city: ["concrete", "glass", "metallic"], ocean: ["sand", "wet"], beach: ["sand", "wet"], river: ["stone", "sand", "wet"],
  lake: ["stone", "wet"], waterfall: ["stone", "wet"], temple: ["stone", "marble"], palace: ["marble", "gold", "stone"],
  castle: ["stone", "weathered"], cave: ["stone", "wet", "rough"], space: ["metallic", "glass"],
  laboratory: ["glass", "plastic", "metallic"], underwater: ["wet", "sand"], battlefield: ["soil", "metallic", "dusty"],
  industrial: ["metallic", "concrete", "rusty"], airport: ["concrete", "glass", "metallic"], road: ["concrete", "dusty"]
};
// environment details (water, atmosphere, life) suggested by environment
const ENV_DETAILS = {
  forest: ["wind-motion", "birds", "particles"], jungle: ["wind-motion", "birds", "insects", "mist"],
  desert: ["heat-haze", "dust"], mountains: ["clouds", "atmospheric-perspective"], village: ["birds", "dust"],
  farmland: ["wind-motion", "birds"], city: ["haze", "dust"], ocean: ["wave", "foam", "ocean-surface", "reflection", "clouds"],
  beach: ["wave", "foam", "shoreline", "wet-surface", "reflection"], river: ["reflection", "ripple", "current"],
  lake: ["reflection", "ripple"], waterfall: ["splash", "foam", "mist", "current"], cave: ["fog"],
  underwater: ["caustics", "refraction", "water-depth-color", "particles"], battlefield: ["smoke", "dust", "debris"]
};

const NARRATOR = /narrator|కథకుడు|వ్యాఖ్యాత/i;
const BIRD_RE = /కాకి|పక్షి|చిలుక|గుడ్లగూబ|హంస|నెమలి|crow|raven|bird|parrot|owl|swan|peacock|sparrow|eagle|duck|hen|rooster/i;
const ANIMAL_RE = /నక్క|సింహం|పులి|ఏనుగు|కుక్క|పిల్లి|కోతి|జింక|ఎలుక|ఎద్దు|ఆవు|గుర్రం|తోడేలు|కుందేలు|ఎలుగుబంటి|fox|lion|tiger|elephant|dog|cat|monkey|deer|mouse|rat|bull|cow|horse|wolf|rabbit|bear|goat|sheep/i;

export const RULE_TAGS = [
  ENV_RULES, TIME_RULES, WEATHER_RULES, EFFECT_RULES, MOTION_RULES, PERIOD_RULES, GENRE_RULES, EMOTION_RULES, USER_CAMERA
].flatMap(rs => rs.flatMap(r => r.tags)).concat(
  Object.values(ENV_MATERIALS).flat(), Object.values(ENV_DETAILS).flat(), Object.values(DIALOGUE_TAG),
  SHOT_TAGS,
  ["indoor-artificial", "daylight", "overcast", "golden", "cool", "warm", "high-contrast", "muted", "vibrant", "filmic", "natural",
   "deep-focus", "shallow-depth-of-field", "background-depth", "foreground-depth", "cinematic-framing", "layered-composition",
   "handheld", "push-in", "dolly-in", "pan", "tracking", "follow", "establishing-shot", "static", "skin", "fabric", "hair", "fur",
   "feather", "lip-sync", "hand-gesture", "blinking", "breathing", "rain-impact", "wet-surface", "puddle", "rain-fall", "snow-fall",
   "lightning-bolt", "volumetric", "volumetric-light", "wind-motion", "rule-of-thirds", "lightning-light", "outdoor", "indoor"]
);

export function loadRegistry(json) {
  const tags = new Map();
  const current = new Set(String(json.current || "").split(/\s+/).filter(Boolean));
  const limits = new Set(String(json.not_achievable || "").split(/\s+/).filter(Boolean));
  for (const [cat, list] of Object.entries(json.categories)) {
    for (const t of String(list).split(/\s+/).filter(Boolean)) {
      if (tags.has(t)) throw new Error(`Duplicate tag in registry: ${t}`);
      const status = limits.has(t) ? "limit" : current.has(t) ? "current" : (json.phase[cat] || "planned");
      tags.set(t, { category: cat, status });
    }
  }
  for (const t of [...current, ...limits]) if (!tags.has(t)) throw new Error(`Registry status refers to unknown tag: ${t}`);
  return { tags, categories: Object.keys(json.categories) };
}

export function buildSpec(scene, project, registry) {
  const why = {};
  const out = new Set();
  const add = (tag, reason) => {
    if (!registry.tags.has(tag)) throw new Error(`Unknown tag "${tag}" (add it to tags.json)`);
    if (!out.has(tag)) { out.add(tag); why[tag] = reason; }
  };
  const apply = (rules, text, label) => {
    let hit = false;
    for (const r of rules) {
      const m = text.match(r.re);
      if (m) { hit = true; r.tags.forEach(t => add(t, `${label}: "${m[0].trim()}"`)); }
    }
    return hit;
  };

  const notes = scene.notes || {};
  const sceneText = [scene.background, scene.environment, scene.description, scene.title, scene.action, ...Object.values(notes)]
    .filter(v => typeof v === "string" && v).join(" . ");
  const lines = scene.dialogues || [];
  const chars = project.characters || [];
  const cast = (scene.characters || []).map(n => chars.find(c => c.name === n)).filter(Boolean).map(c => {
    const t = [c.species, c.name, c.description].join(" ");
    return { name: c.name, kind: BIRD_RE.test(t) ? "bird" : ANIMAL_RE.test(t) ? "animal" : "human", gender: c.gender };
  });

  // 1. environment, time, weather, effects, motion, period, genre
  const hasEnv = apply(ENV_RULES, sceneText, "scene text");
  apply(WEATHER_RULES, sceneText, "weather");
  const hasTime = apply(TIME_RULES, sceneText, "time");
  apply(EFFECT_RULES, sceneText, "effect");
  apply(MOTION_RULES, [scene.action, scene.description].filter(Boolean).join(" . "), "action");
  apply(PERIOD_RULES, sceneText + " " + (project.story || ""), "period");
  apply(GENRE_RULES, sceneText, "genre");

  // 2. emotion: dialogue tags first, then scene words
  for (const d of lines) {
    const m = String(d.text || "").match(/^\s*[\[(]\s*([A-Za-z]+)\s*[\])]/);
    if (m && DIALOGUE_TAG[m[1].toLowerCase()]) add(DIALOGUE_TAG[m[1].toLowerCase()], `dialogue tag [${m[1]}]`);
  }
  const moodText = [notes.mood, notes.emotion, notes.expression].filter(Boolean).join(" ");
  apply(EMOTION_RULES, moodText, "scene mood");
  apply(EMOTION_RULES, sceneText, "scene text");

  // interiors: palace/laboratory are indoors unless an outdoor place (garden, forest...) is also named
  if ((out.has("palace") || out.has("laboratory")) && !out.has("outdoor")) add("indoor", "interior building");

  // 3. fill in lighting defaults
  const indoor = out.has("indoor") && !out.has("outdoor");
  if (!hasTime) {
    if (indoor) add("indoor-artificial", "default for indoor scenes");
    else add(out.has("rainy") || out.has("stormy") || out.has("foggy") || out.has("cloudy") ? "overcast" : "daylight", "default time of day");
  }
  if (out.has("moonlight") && indoor) add("indoor-artificial", "night indoors");
  if (out.has("sunrise") || out.has("sunset")) add("golden-hour", "low sun");
  if (out.has("stormy")) add("lightning-bolt", "storm");
  if (out.has("rainy")) { add("rain-fall", "rain"); add("rain-impact", "rain"); add("wet-surface", "rain"); add("puddle", "rain"); }
  if (out.has("snowy")) add("snow-fall", "snow");
  if (out.has("windy")) add("wind-motion", "wind");
  if (out.has("foggy")) { add("fog", "fog"); add("volumetric", "fog"); }

  // 4. materials and environment details, only for environments found
  const envNow = [...out].filter(t => registry.tags.get(t)?.category === "environment");
  for (const e of envNow) {
    (ENV_MATERIALS[e] || []).forEach(t => add(t, `material for ${e}`));
    (ENV_DETAILS[e] || []).forEach(t => add(t, `detail for ${e}`));
  }
  if (cast.some(c => c.kind === "human")) ["skin", "fabric", "hair"].forEach(t => add(t, "human cast"));
  if (cast.some(c => c.kind === "animal")) add("fur", "animal cast");
  if (cast.some(c => c.kind === "bird")) add("feather", "bird cast");

  // 5. character motion
  if (cast.length) { add("breathing", "characters present"); add("blinking", "characters present"); }
  const speakers = new Set(lines.filter(d => d.type !== "narration" && !NARRATOR.test(d.speaker || "")).map(d => d.speaker));
  if (lines.some(d => d.type !== "narration")) add("lip-sync", "spoken dialogue");
  if (cast.some(c => c.kind === "human") && speakers.size) add("hand-gesture", "human dialogue");

  // 6. camera
  const userCam = [scene.camera, notes.shot, notes.camera].filter(Boolean).join(" ");
  const camTags = [];
  let source = "auto", reason = "";
  if (userCam && USER_CAMERA.some(r => r.re.test(userCam))) {
    for (const r of USER_CAMERA) if (r.re.test(userCam)) camTags.push(...r.tags);
    source = "user"; reason = `requested: "${userCam}"`;
  } else {
    const moving = out.has("natural-walk") || out.has("run");
    const emotional = ["afraid", "sad", "angry", "emotional", "determined"].some(t => out.has(t));
    const tense = ["tense", "suspenseful", "mysterious"].some(t => out.has(t));
    const first = project.scenes && project.scenes[0] && project.scenes[0].number === scene.number;
    if (moving) { camTags.push("medium-shot", "tracking", "follow"); reason = "someone is moving: follow them"; }
    else if (!cast.length && !lines.some(d => d.type !== "narration")) { camTags.push("wide-shot", "pan"); reason = "no characters: show the place"; }
    else if (emotional && speakers.size <= 1) { camTags.push("close-up", "push-in"); reason = "one emotional speaker: move in on the face"; }
    else if (tense) { camTags.push("medium-shot", "handheld", "push-in"); reason = "tense mood: unsteady, closing in"; }
    else if (cast.length >= 3) { camTags.push("wide-shot", "dolly-in"); reason = "three or more characters: keep everyone in frame"; }
    else if (first && out.has("outdoor")) { camTags.push("establishing-shot", "wide-shot", "dolly-in"); reason = "first outdoor scene: establish the place"; }
    else { camTags.push("medium-shot", "dolly-in"); reason = "default: gentle push toward the speakers"; }
  }
  camTags.forEach(t => add(t, `camera (${source})`));
  const shot = camTags.find(t => LENS[t]) || "medium-shot";
  const lens_mm = LENS[shot];
  const movement = camTags.filter(t => !LENS[t]);
  if (!movement.length) { add("static", "no movement requested"); movement.push("static"); }
  add("cinematic-framing", "always");
  if (["close-up", "extreme-close-up", "medium-close-up"].includes(shot)) { add("shallow-depth-of-field", "tight shot"); add("foreground-depth", "tight shot"); }
  else if (["wide-shot", "extreme-wide-shot", "establishing-shot", "aerial"].includes(shot)) { add("deep-focus", "wide shot"); add("background-depth", "wide shot"); }
  if (cast.length >= 3) add("layered-composition", "three or more characters");

  // 7. colour grade from mood
  if (["afraid", "tense", "suspenseful", "mysterious"].some(t => out.has(t))) { add("cool", "mood"); add("high-contrast", "mood"); }
  else if (out.has("sad")) { add("muted", "mood"); add("cool", "mood"); }
  else if (["happy", "joyful", "peaceful"].some(t => out.has(t))) { add("warm", "mood"); add("vibrant", "mood"); }
  else if (out.has("golden-hour")) add("golden", "low sun");
  else add("natural", "default grade");
  add("filmic", "default");

  const generic = !hasEnv;
  const tags = [...out];
  const bucket = { now: [], planned: {}, limits: [] };
  for (const t of tags) {
    const s = registry.tags.get(t).status;
    if (s === "current") bucket.now.push(t);
    else if (s === "limit") bucket.limits.push(t);
    else (bucket.planned[s] = bucket.planned[s] || []).push(t);
  }
  const pick = cat => tags.filter(t => registry.tags.get(t).category === cat);
  const enhanced = [
    (scene.background || scene.description || scene.action || "").toString().trim(),
    `Setting: ${pick("environment").join(", ") || "open area (no environment recognised)"}.`,
    `Light: ${pick("lighting").join(", ") || "default"}. Weather: ${pick("weather").join(", ") || "clear"}.`,
    `Camera: ${shot} ${lens_mm}mm, ${movement.join(" + ")} (${reason}).`,
    `Mood: ${pick("emotion").join(", ") || "neutral"}. Grade: ${pick("grading").join(", ")}.`,
    `Details: ${[...pick("materials"), ...pick("water"), ...pick("atmosphere"), ...pick("effects")].join(", ") || "none"}.`
  ].join(" ");

  return {
    scene: scene.number, generic, cast, tags, why,
    camera: { shot, lens_mm, movement, source, reason },
    support: bucket, enhanced_prompt: enhanced
  };
}
