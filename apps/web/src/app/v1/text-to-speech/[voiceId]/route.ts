import { NextResponse } from "next/server";
import { authenticateApiKeyFromHeaders } from "@/lib/api-keys";
import { InsufficientCreditsError } from "@/lib/credits";
import { STUDIO_MAX_CHARS } from "@/lib/tts-constants";
import { runMeteredTtsGeneration, VoiceNotFoundError } from "@/lib/tts-service";

export async function POST(
  req: Request,
  context: { params: Promise<{ voiceId: string }> }
) {
  try {
    const auth = await authenticateApiKeyFromHeaders(req.headers);
    if (!auth) {
      return NextResponse.json(
        { error: "Unauthorized. Provide a valid xi-api-key or Authorization: Bearer token." },
        { status: 401 }
      );
    }

    const { voiceId } = await context.params;
    const body = (await req.json()) as {
      text?: string;
      output_format?: "mp3" | "wav";
      emotion?: string;
      voice_settings?: {
        stability?: number;
        similarity_boost?: number;
        style?: number;
        speed?: number;
      };
    };

    const text = body.text?.trim() || "";
    if (!text) {
      return NextResponse.json({ error: "Field 'text' is required." }, { status: 400 });
    }
    if (text.length > STUDIO_MAX_CHARS) {
      return NextResponse.json(
        { error: `Text exceeds maximum length of ${STUDIO_MAX_CHARS} characters.` },
        { status: 400 }
      );
    }

    const result = await runMeteredTtsGeneration({
      workspaceId: auth.workspace.id,
      userId: auth.apiKey.userId,
      voiceId,
      text,
      format: body.output_format === "wav" ? "wav" : "mp3",
      speed: body.voice_settings?.speed ?? 1.0,
      stability: body.voice_settings?.stability ?? 0.5,
      similarity: body.voice_settings?.similarity_boost ?? 0.75,
      style: body.voice_settings?.style ?? 0.2,
      emotion: body.emotion || "neutral",
      apiKeyId: auth.apiKey.id,
    });

    return new NextResponse(new Uint8Array(result.audioBuffer), {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Length": String(result.audioBuffer.length),
        "x-generation-id": result.generation.id,
        "x-character-cost": String(result.generation.creditsUsed),
        "x-credits-remaining": String(result.balanceAfter),
        "x-provider-used": result.generation.providerUsed,
      },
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
