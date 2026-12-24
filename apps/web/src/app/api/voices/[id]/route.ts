import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { generations, voices } from "@/db/schema";
import { appendSampleWithWorker } from "@/lib/ai-worker";
import { getAuthContext } from "@/lib/auth";
import { deleteAudioObject, getAudioObject, putAudioObject } from "@/lib/storage";

function resolveLanguageLabel(language: string): string {
  if (language === "hi") return "Hindi";
  if (language === "en-in") return "English (India)";
  if (language === "multilingual") return "Multilingual (EN + HI)";
  return "English";
}

function resolveProviderVoice(language: string, gender: string): string {
  if (language === "hi") return gender === "male" ? "madhur-hi" : "swara-hi";
  if (language === "en-in") return gender === "male" ? "prabhat-in" : "neerja-in";
  return gender === "male" ? "andrew-en" : "aria-en";
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseInitialized();
    const auth = await getAuthContext();
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { id } = await context.params;
    const [existing] = await db
      .select()
      .from(voices)
      .where(and(eq(voices.id, id), eq(voices.workspaceId, auth.workspace.id), eq(voices.isCustom, true)))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Custom voice not found." }, { status: 404 });
    }

    const formData = await req.formData();
    const name = String(formData.get("name") || existing.name).trim();
    const description = String(formData.get("description") ?? existing.description).trim();
    const language = String(formData.get("language") || existing.language).trim();
    const gender = String(formData.get("gender") || existing.gender).trim();
    const useCase = String(formData.get("useCase") || existing.useCase).trim();
    const sampleMode = formData.get("sampleMode") === "replace" ? "replace" : "append";
    const file = formData.get("file");

    if (name.length < 2) {
      return NextResponse.json({ error: "Voice name must be at least 2 characters." }, { status: 400 });
    }

    let nextQualityScore = existing.qualityScore;
    let nextDescription = description;
    let sampleAudioKey = existing.sampleAudioKey || `voice-samples/${auth.workspace.id}/${existing.id}.wav`;

    if (file instanceof File && file.size > 0) {
      const existingBuf = existing.sampleAudioKey ? await getAudioObject(existing.sampleAudioKey) : null;
      const merged = await appendSampleWithWorker({
        file,
        existingSampleBase64: existingBuf ? existingBuf.toString("base64") : "",
        mode: sampleMode,
      });

      const wavBuf = Buffer.from(merged.reference_wav_base64, "base64");
      await putAudioObject(sampleAudioKey, wavBuf, "audio/wav");
      nextQualityScore = merged.analysis.quality_score;
      if (!formData.get("description")) {
        nextDescription = `Cloned voice (${merged.analysis.duration_sec}s sample, ${merged.analysis.snr_db} dB SNR).`;
      }
    }

    const [updated] = await db
      .update(voices)
      .set({
        name,
        description: nextDescription,
        language,
        languageLabel: resolveLanguageLabel(language),
        gender,
        useCase,
        providerVoice: resolveProviderVoice(language, gender),
        sampleAudioKey,
        qualityScore: nextQualityScore,
      })
      .where(and(eq(voices.id, existing.id), eq(voices.workspaceId, auth.workspace.id)))
      .returning();

    return NextResponse.json({
      voice: {
        ...updated,
        sampleAudioUrl: updated.sampleAudioKey ? `/api/audio/${updated.sampleAudioKey}` : null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update custom voice" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  await ensureDatabaseInitialized();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const [existing] = await db
    .select()
    .from(voices)
    .where(and(eq(voices.id, id), eq(voices.workspaceId, auth.workspace.id), eq(voices.isCustom, true)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Custom voice not found." }, { status: 404 });
  }

  const relatedGens = await db
    .select({ id: generations.id, audioKey: generations.audioKey })
    .from(generations)
    .where(and(eq(generations.voiceId, existing.id), eq(generations.workspaceId, auth.workspace.id)));

  for (const gen of relatedGens) {
    await deleteAudioObject(gen.audioKey);
  }
  await db
    .delete(generations)
    .where(and(eq(generations.voiceId, existing.id), eq(generations.workspaceId, auth.workspace.id)));

  await db
    .delete(voices)
    .where(and(eq(voices.id, existing.id), eq(voices.workspaceId, auth.workspace.id)));

  if (existing.sampleAudioKey) {
    await deleteAudioObject(existing.sampleAudioKey);
  }

  return NextResponse.json({ ok: true });
}
