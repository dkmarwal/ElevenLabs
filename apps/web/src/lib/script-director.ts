export interface StrippedCueLine {
  kind: "chapter" | "timestamp" | "music" | "voice_direction";
  text: string;
}

export interface DirectedScriptAnalysis {
  rawText: string;
  spokenText: string;
  hasDirections: boolean;
  voiceDirection: string | null;
  musicDirection: string | null;
  musicFadeIn: boolean;
  detectedEmotion: string | null;
  recommendedSpeed: number | null;
  strippedLines: StrippedCueLine[];
  detectedChapters: string[];
  detectedTimestamps: string[];
}

const CHAPTER_HEADER_RE =
  /^\s*(?:chapter|section|part|scene|act|episode|अध्याय|भाग)\s+\d+(?:\s*[:–—.\-|].*)?$/i;
const CHAPTER_LABEL_RE =
  /^\s*(?:chapter|section|scene|episode|अध्याय)\s*[:–—-]\s*.+$/i;
const TIMESTAMP_LINE_RE =
  /^\s*\[?\d{1,2}:\d{2}(?::\d{2})?(?:\s*[–—-]\s*\d{1,2}:\d{2}(?::\d{2})?)?\]?(?:\s*[|–—-].*)?$/;

const BGM_STANDALONE_HEADER_RE =
  /^\s*(?:background\s*music|bg\s*music|bgm|music\s*cue|soundtrack|बैकग्राउंड\s*म्यूजिक|संगीत)\s*[:\-–—.]?\s*$/i;
const BGM_INLINE_HEADER_RE =
  /^\s*[\[(]?(?:background\s*music|bg\s*music|bgm|music\s*cue|music|soundtrack|बैकग्राउंड\s*म्यूजिक|संगीत)\s*[:\-–—]\s*(.+?)[\])]?\s*$/i;
const VOICEOVER_HEADER_RE =
  /^\s*[\[(]?(?:voice\s*over|voiceover|voice\s*direction|voice\s*instruction|voice\s*style|voice\s*tone|narrator\s*(?:tone|style|note)?|delivery|tone|style|वॉइसओवर|आवाज़\s*का\s*अंदाज़)\s*[:\-–—]\s*(.+?)[\])]?\s*$/i;

const BRACKET_MUSIC_CUE_RE =
  /^\s*[\[(](?=[^\]\)]*(?:music|bgm|soundtrack|cinematic|fade|म्यूजिक|संगीत|शुरू))(.+?)[\])]\s*$/i;
const BRACKET_TONE_CUE_RE =
  /^\s*[\[(](?=[^\]\)]*(?:deep|emotional|tone|voice|calm|sad|excited|cheerful|serious|inspirational|warm|slowly|softly|whisper|pause|beat|भावुक|गंभीर|धीरे))(.+?)[\])]\s*$/i;

const INLINE_PAUSE_TAG_RE = /[\[(]\s*(?:pause|beat)(?:\s+\d+(?:\.\d+)?s?)?\s*[\])]/gi;
const INLINE_STYLE_TAG_RE =
  /[\[(]\s*(?:deep|emotional|deep,?\s*emotional|inspirational|calm|sad|happy|cheerful|excited|serious|warm|softly|slowly|whispers?|whispering|sighs?|laughs?|music\s*:[^\]\)]*)\s*[\])]/gi;

function stripMarkdownWrappers(line: string): string {
  return line
    .replace(/^\s*#{1,6}\s+/, "")
    .replace(/^\s*[*_`]+|[*_`]+\s*$/g, "")
    .trim();
}

function resolveEmotionAndSpeed(
  hintText: string | null
): { emotion: string | null; speed: number | null } {
  if (!hintText || !hintText.trim()) {
    return { emotion: null, speed: null };
  }
  const h = hintText.toLowerCase();

  const isDeep = /\b(deep|heavy|bass|baritone|grave)\b|गंभीर|भारी/.test(h);
  const isEmotional = /\b(emotional|emotion|heartfelt|touching|sad|melancholy|moving)\b|भावुक|इमोशनल/.test(
    h
  );
  const isInspirational = /\b(inspirational|inspiring|motivational|powerful|cinematic|epic)\b|प्रेरणादायक/.test(
    h
  );
  const isCalm = /\b(calm|soothing|documentary|peaceful|gentle|soft|relaxed)\b|शांत/.test(h);
  const isSerious = /\b(serious|news|authoritative|formal|strict)\b|सीरियस/.test(h);
  const isExcited = /\b(excited|energetic|hype|enthusiastic|passionate)\b|उत्साही/.test(h);
  const isCheerful = /\b(cheerful|happy|upbeat|bright|joyful)\b|खुश/.test(h);
  const isWarm = /\b(warm|friendly|conversational|narrative|storytelling)\b/.test(h);

  let emotion: string | null = null;
  let speed: number | null = null;

  if (isDeep && isEmotional) {
    emotion = "deep_emotional";
    speed = 0.92;
  } else if (isDeep) {
    emotion = "deep";
    speed = 0.94;
  } else if (isEmotional) {
    emotion = "emotional";
    speed = 0.93;
  } else if (isInspirational) {
    emotion = "inspirational";
    speed = 0.95;
  } else if (isCalm) {
    emotion = "calm";
    speed = 0.95;
  } else if (isSerious) {
    emotion = "serious";
    speed = 0.97;
  } else if (isExcited) {
    emotion = "excited";
    speed = 1.06;
  } else if (isCheerful) {
    emotion = "cheerful";
    speed = 1.03;
  } else if (isWarm) {
    emotion = "warm";
    speed = 1.0;
  }

  if (/\b(slow|slowly|deliberate|measured)\b|धीरे|आराम से/.test(h)) {
    speed = Math.min(speed ?? 1.0, 0.9);
  } else if (/\b(fast|quick|brisk|rapid)\b|तेज़/.test(h)) {
    speed = Math.max(speed ?? 1.0, 1.08);
  }

  return { emotion, speed };
}

function detectFadeIn(musicText: string | null): boolean {
  if (!musicText) return false;
  return /\b(fade\s*in|slowly|gradual|gradually|softly\s*begin|build\s*up)\b|धीरे|शुरू\s*करें|आहिस्ता/.test(
    musicText.toLowerCase()
  );
}

function extractMusicFromExtraInstruction(extra: string): string | null {
  const m = extra.match(
    /(?:background\s*music|bgm|music|म्यूजिक|संगीत)\s*(?:[:\-–—]|with|like)?\s*(.+)$/i
  );
  if (m && m[1]?.trim()) {
    return m[1].trim();
  }
  if (/\b(cinematic|music|bgm|piano|ambient|orchestral|instrumental)\b|म्यूजिक|संगीत/.test(extra.toLowerCase())) {
    return extra.trim();
  }
  return null;
}

export function parseDirectedScript(
  rawScript: string,
  extraInstruction?: string | null
): DirectedScriptAnalysis {
  const lines = rawScript.split(/\r?\n/);
  const spokenLines: string[] = [];
  const strippedLines: StrippedCueLine[] = [];
  const detectedChapters: string[] = [];
  const detectedTimestamps: string[] = [];
  const voiceDirections: string[] = [];
  const musicDirections: string[] = [];

  let expectingMusicCue = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (spokenLines.length > 0 && spokenLines[spokenLines.length - 1] !== "") {
        spokenLines.push("");
      }
      continue;
    }

    const cleanLine = stripMarkdownWrappers(trimmed);

    if (CHAPTER_HEADER_RE.test(cleanLine) || CHAPTER_LABEL_RE.test(cleanLine)) {
      expectingMusicCue = false;
      detectedChapters.push(cleanLine);
      strippedLines.push({ kind: "chapter", text: cleanLine });
      continue;
    }

    if (TIMESTAMP_LINE_RE.test(cleanLine)) {
      expectingMusicCue = false;
      detectedTimestamps.push(cleanLine);
      strippedLines.push({ kind: "timestamp", text: cleanLine });
      continue;
    }

    if (BGM_STANDALONE_HEADER_RE.test(cleanLine)) {
      expectingMusicCue = true;
      strippedLines.push({ kind: "music", text: cleanLine });
      continue;
    }

    const bgmInlineMatch = cleanLine.match(BGM_INLINE_HEADER_RE);
    if (bgmInlineMatch) {
      expectingMusicCue = false;
      const cue = bgmInlineMatch[1].trim();
      musicDirections.push(cue);
      strippedLines.push({ kind: "music", text: cleanLine });
      continue;
    }

    const voMatch = cleanLine.match(VOICEOVER_HEADER_RE);
    if (voMatch) {
      expectingMusicCue = false;
      voiceDirections.push(voMatch[1].trim());
      strippedLines.push({ kind: "voice_direction", text: cleanLine });
      continue;
    }

    if (expectingMusicCue) {
      expectingMusicCue = false;
      musicDirections.push(cleanLine);
      strippedLines.push({ kind: "music", text: cleanLine });
      continue;
    }

    const bracketMusic = cleanLine.match(BRACKET_MUSIC_CUE_RE);
    if (bracketMusic) {
      musicDirections.push(bracketMusic[1].trim());
      strippedLines.push({ kind: "music", text: cleanLine });
      continue;
    }

    const bracketTone = cleanLine.match(BRACKET_TONE_CUE_RE);
    if (bracketTone) {
      voiceDirections.push(bracketTone[1].trim());
      strippedLines.push({ kind: "voice_direction", text: cleanLine });
      continue;
    }

    // Inline cues inside dialogue lines
    let lineForSpeech = trimmed;
    const inlineTags = lineForSpeech.match(INLINE_STYLE_TAG_RE);
    if (inlineTags) {
      for (const tag of inlineTags) {
        voiceDirections.push(tag.replace(/^[\[(]|[\])]$/g, "").trim());
      }
      lineForSpeech = lineForSpeech.replace(INLINE_STYLE_TAG_RE, " ");
    }

    lineForSpeech = lineForSpeech.replace(INLINE_PAUSE_TAG_RE, " ... ");
    lineForSpeech = lineForSpeech.replace(/\s{2,}/g, " ").trim();

    if (lineForSpeech) {
      spokenLines.push(lineForSpeech);
    }
  }

  let spokenText = spokenLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

  // Safety guard: never drop everything if caller provided only ambiguous short text with no spoken output
  if (!spokenText && rawScript.trim() && strippedLines.length === 0) {
    spokenText = rawScript.trim();
  }

  const trimmedExtra = extraInstruction?.trim() || "";
  const combinedVoiceHint = [
    ...voiceDirections,
    ...(trimmedExtra ? [trimmedExtra] : []),
  ]
    .join(", ")
    .trim() || null;

  let musicDirection = musicDirections.join("; ").trim() || null;
  if (!musicDirection && trimmedExtra) {
    musicDirection = extractMusicFromExtraInstruction(trimmedExtra);
  }

  const { emotion, speed } = resolveEmotionAndSpeed(combinedVoiceHint);
  const musicFadeIn = detectFadeIn(musicDirection) || detectFadeIn(trimmedExtra);

  return {
    rawText: rawScript,
    spokenText,
    hasDirections: strippedLines.length > 0 || Boolean(trimmedExtra),
    voiceDirection: combinedVoiceHint,
    musicDirection,
    musicFadeIn,
    detectedEmotion: emotion,
    recommendedSpeed: speed,
    strippedLines,
    detectedChapters,
    detectedTimestamps,
  };
}
