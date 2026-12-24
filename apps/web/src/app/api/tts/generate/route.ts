import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { voices } from "@/db/schema";
import { synthesizeWithWorker } from "@/lib/ai-worker";
import { getAuthContext } from "@/lib/auth";
import { InsufficientCreditsError } from "@/lib/credits";
import { DEMO_PLAYGROUND_MAX_CHARS, STUDIO_MAX_CHARS } from "@/lib/tts-constants";
import { runMeteredTtsGeneration, VoiceNotFoundError } from "@/lib/tts-service";

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const body = (await req.json()) as {
      text?: string;
      voiceId?: string;
      language?: string;
      format?: "mp3" | "wav";
      speed?: number;
      stability?: number;
      similarity?: number;
      style?: number;
      emotion?: string;
      demoPlayground?: boolean;
      parseDirections?: boolean;
      directorInstruction?: string;
      includeBackgroundMusic?: boolean;
      musicPrompt?: string;
      musicFadeIn?: boolean;
      musicVolume?: number;
    };

    const text = body.text?.trim() || "";
    const voiceId = body.voiceId || "aria-en";

    if (!text) {
      return NextResponse.json({ error: "Please enter some text to synthesize." }, { status: 400 });
    }

    const auth = await getAuthContext();

    // Public interactive landing page demo playground (capped length, no auth required)
    if (body.demoPlayground && !auth) {
      if (text.length > DEMO_PLAYGROUND_MAX_CHARS) {
        return NextResponse.json(
          { error: `Demo playground is limited to ${DEMO_PLAYGROUND_MAX_CHARS} characters. Sign in for full studio access.` },
          { status: 400 }
        );
      }

      const [voice] = await db.select().from(voices).where(eq(voices.id, voiceId)).limit(1);
      if (!voice || !voice.isPublic) {
        return NextResponse.json({ error: "Demo voice not found." }, { status: 404 });
      }

      const workerOut = await synthesizeWithWorker({
        text,
        voiceId: voice.id,
        providerVoice: voice.providerVoice,
        language: voice.language,
        format: "mp3",
        speed: Math.max(0.7, Math.min(1.5, Number(body.speed ?? 1.0))),
        stability: 0.5,
        similarity: 0.75,
        style: 0.25,
        emotion: body.emotion || "neutral",
        gender: voice.gender,
      });

      return NextResponse.json({
        demo: true,
        audioDataUrl: `data:${workerOut.contentType};base64,${workerOut.audioBuffer.toString("base64")}`,
        durationMs: workerOut.durationMs,
        waveformPeaks: workerOut.waveformPeaks,
        providerUsed: workerOut.providerUsed,
        voiceName: voice.name,
      });
    }

    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    if (text.length > STUDIO_MAX_CHARS) {
      return NextResponse.json(
        { error: `Text exceeds maximum studio length of ${STUDIO_MAX_CHARS} characters.` },
        { status: 400 }
      );
    }

    const result = await runMeteredTtsGeneration({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      voiceId,
      text,
      language: body.language,
      format: body.format === "wav" ? "wav" : "mp3",
      speed: body.speed,
      stability: body.stability,
      similarity: body.similarity,
      style: body.style,
      emotion: body.emotion,
      parseDirections: body.parseDirections ?? true,
      directorInstruction: body.directorInstruction,
      includeBackgroundMusic: body.includeBackgroundMusic,
      musicPrompt: body.musicPrompt,
      musicFadeIn: body.musicFadeIn,
      musicVolume: body.musicVolume,
    });

    return NextResponse.json({
      generation: {
        ...result.generation,
        audioUrl: `/api/audio/${result.generation.audioKey}`,
      },
      creditBalance: result.balanceAfter,
      directedSummary: result.directedSummary,
    });
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      return NextResponse.json(
        { error: err.message, required: err.required, available: err.available },
        { status: 402 }
      );
    }
    if (err instanceof VoiceNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Speech synthesis failed" },
      { status: 500 }
    );
  }
}
