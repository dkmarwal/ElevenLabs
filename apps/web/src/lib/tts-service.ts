import crypto from "node:crypto";
import { and, eq, isNull, or } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { generations, voices } from "@/db/schema";
import { callWorkerJson, synthesizeWithWorker } from "./ai-worker";
import { creditWorkspace, debitWorkspaceCredits } from "./credits";
import { parseDirectedScript } from "./script-director";
import { getAudioObject, putAudioObject } from "./storage";
import { calculateCreditsForText } from "./tts-constants";

export interface RunTtsGenerationInput {
  workspaceId: string;
  userId: string;
  voiceId: string;
  text: string;
  language?: string;
  format?: "mp3" | "wav";
  speed?: number;
  stability?: number;
  similarity?: number;
  style?: number;
  emotion?: string;
  apiKeyId?: string | null;
  parseDirections?: boolean;
  directorInstruction?: string;
  includeBackgroundMusic?: boolean;
  musicPrompt?: string;
  musicFadeIn?: boolean;
  musicVolume?: number;
}

export class VoiceNotFoundError extends Error {
  constructor(voiceId: string) {
    super(`Voice '${voiceId}' not found or not accessible in this workspace.`);
    this.name = "VoiceNotFoundError";
  }
}

function resolveEffectiveLanguage(
  requestedLang: string | undefined,
  voiceLang: string,
  text: string
): string {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (!requestedLang || requestedLang === "auto") {
    if (hasDevanagari) return "hi";
    if (voiceLang === "multilingual") return "en";
    return voiceLang;
  }
  return requestedLang;
}

export async function runMeteredTtsGeneration(input: RunTtsGenerationInput) {
  await ensureDatabaseInitialized();
  const rawText = input.text.trim();
  if (!rawText) {
    throw new Error("Text input cannot be empty.");
  }

  const directed = input.parseDirections
    ? parseDirectedScript(rawText, input.directorInstruction)
    : null;
  const cleanText = directed ? directed.spokenText.trim() : rawText;
  if (!cleanText) {
    throw new Error("Script only contains direction headers/cues. Please include spoken lines.");
  }

  const [voice] = await db
    .select()
    .from(voices)
    .where(
      and(
        eq(voices.id, input.voiceId),
        or(isNull(voices.workspaceId), eq(voices.workspaceId, input.workspaceId))
      )
    )
    .limit(1);

  if (!voice) {
    throw new VoiceNotFoundError(input.voiceId);
  }

  const format: "mp3" | "wav" = input.format === "wav" ? "wav" : "mp3";
  const rawSpeed = Number(input.speed ?? 1.0);
  const effectiveSpeed =
    Math.abs(rawSpeed - 1.0) < 0.01 && directed?.recommendedSpeed
      ? directed.recommendedSpeed
      : rawSpeed;
  const speed = Math.max(0.5, Math.min(2.0, effectiveSpeed));
  const stability = Math.max(0.0, Math.min(1.0, Number(input.stability ?? 0.5)));
  const similarity = Math.max(0.0, Math.min(1.0, Number(input.similarity ?? 0.75)));
  const style = Math.max(0.0, Math.min(1.0, Number(input.style ?? 0.2)));
  const requestedEmotion = input.emotion || "neutral";
  const emotion =
    requestedEmotion === "neutral" && directed?.detectedEmotion
      ? directed.detectedEmotion
      : requestedEmotion;
  const effectiveLanguage = resolveEffectiveLanguage(input.language, voice.language, cleanText);

  const effectiveMusicPrompt = input.musicPrompt?.trim() || directed?.musicDirection || "";
  const shouldMixBgm = Boolean(input.includeBackgroundMusic && effectiveMusicPrompt);

  let sampleAudioBase64: string | null = null;
  if (voice.isCustom && voice.sampleAudioKey) {
    const sampleBuf = await getAudioObject(voice.sampleAudioKey);
    if (sampleBuf) {
      sampleAudioBase64 = sampleBuf.toString("base64");
    }
  }

  const creditsRequired = calculateCreditsForText(cleanText) + (shouldMixBgm ? 50 : 0);
  const generationId = crypto.randomUUID();
  const txType = input.apiKeyId ? "api_tts_debit" : "tts_debit";

  const balanceAfter = await debitWorkspaceCredits({
    workspaceId: input.workspaceId,
    userId: input.userId,
    apiKeyId: input.apiKeyId ?? null,
    amount: creditsRequired,
    type: txType,
    description: `${input.apiKeyId ? "API" : "Studio"} speech generation (${voice.name}, ${cleanText.length} chars${shouldMixBgm ? " + BGM mix" : ""})`,
    metadata: { voiceId: voice.id, format, generationId, language: effectiveLanguage, hasBgm: shouldMixBgm },
  });

  try {
    const workerOut = await synthesizeWithWorker({
      text: cleanText,
      voiceId: voice.id,
      providerVoice: voice.providerVoice,
      language: effectiveLanguage,
      format,
      speed,
      stability,
      similarity,
      style,
      emotion,
      gender: voice.gender,
      sampleAudioBase64,
    });

    let finalBuffer = workerOut.audioBuffer;
    let finalDurationMs = workerOut.durationMs;
    let finalPeaks = workerOut.waveformPeaks;
    let finalProviderUsed = workerOut.providerUsed;

    if (shouldMixBgm) {
      const mixed = await callWorkerJson<{
        audio_base64: string;
        duration_ms: number;
        waveform_peaks: number[];
      }>(
        "/tools/mix-bgm",
        {
          voice_base64: workerOut.audioBuffer.toString("base64"),
          voice_ext: format,
          music_prompt: effectiveMusicPrompt,
          fade_in: input.musicFadeIn ?? directed?.musicFadeIn ?? true,
          bgm_volume: Math.max(0.06, Math.min(0.45, Number(input.musicVolume ?? 0.2))),
          output_format: format,
        },
        300000
      );
      finalBuffer = Buffer.from(mixed.audio_base64, "base64");
      finalDurationMs = mixed.duration_ms;
      finalPeaks = mixed.waveform_peaks;
      finalProviderUsed = `${workerOut.providerUsed}+bgm`;
    }

    const audioKey = `generations/${input.workspaceId}/${generationId}.${format}`;
    await putAudioObject(audioKey, finalBuffer, workerOut.contentType);

    const [generation] = await db
      .insert(generations)
      .values({
        id: generationId,
        workspaceId: input.workspaceId,
        userId: input.userId,
        voiceId: voice.id,
        voiceName: voice.name,
        text: cleanText,
        characterCount: cleanText.length,
        creditsUsed: creditsRequired,
        language: effectiveLanguage,
        format,
        speed,
        stability,
        similarity,
        style,
        emotion,
        providerUsed: finalProviderUsed,
        status: "completed",
        audioKey,
        durationMs: finalDurationMs,
        waveformPeaks: finalPeaks,
        apiKeyId: input.apiKeyId ?? null,
      })
      .returning();

    return {
      generation,
      audioBuffer: finalBuffer,
      contentType: workerOut.contentType,
      balanceAfter,
      directedSummary: directed
        ? {
            strippedCount: directed.strippedLines.length,
            voiceDirection: directed.voiceDirection,
            musicDirection: effectiveMusicPrompt || null,
            appliedEmotion: emotion,
            appliedSpeed: speed,
            mixedBgm: shouldMixBgm,
          }
        : null,
    };
  } catch (err) {
    await creditWorkspace({
      workspaceId: input.workspaceId,
      userId: input.userId,
      amount: creditsRequired,
      type: "refund",
      description: `Automatic refund for failed generation (${voice.name})`,
      metadata: { generationId },
    });
    throw err;
  }
}
