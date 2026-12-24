import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { db, ensureDatabaseInitialized } from "@/db";
import { voices } from "@/db/schema";
import {
  analyzeSampleWithWorker,
  appendSampleWithWorker,
  cloneVoiceWithWorker,
} from "@/lib/ai-worker";
import { getAuthContext } from "@/lib/auth";
import { putAudioObject } from "@/lib/storage";

export async function POST(req: Request) {
  try {
    await ensureDatabaseInitialized();
    const auth = await getAuthContext();
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const formData = await req.formData();
    const action = (formData.get("action") as string) || "clone";
    const uploadedFiles = formData
      .getAll("files")
      .filter((item): item is File => item instanceof File && item.size > 0);
    const singleFile = formData.get("file");
    if (uploadedFiles.length === 0 && singleFile instanceof File && singleFile.size > 0) {
      uploadedFiles.push(singleFile);
    }

    if (uploadedFiles.length === 0) {
      return NextResponse.json({ error: "At least one audio sample file is required." }, { status: 400 });
    }

    if (action === "analyze") {
      const analysis = await analyzeSampleWithWorker(uploadedFiles[0]);
      return NextResponse.json({ analysis });
    }

    const name = String(formData.get("name") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const language = String(formData.get("language") || "multilingual").trim();
    const accent = String(formData.get("accent") || "Custom").trim();
    const gender = String(formData.get("gender") || "female").trim();
    const useCase = String(formData.get("useCase") || "conversational").trim();
    const consentAccepted = String(formData.get("consentAccepted") || "") === "true";

    if (name.length < 2) {
      return NextResponse.json({ error: "Voice name must be at least 2 characters." }, { status: 400 });
    }
    if (!consentAccepted) {
      return NextResponse.json(
        { error: "You must confirm voice ownership / explicit speaker consent before cloning." },
        { status: 400 }
      );
    }

    const cloned = await cloneVoiceWithWorker({
      file: uploadedFiles[0],
      name,
      language,
      gender,
      consentAccepted,
    });

    let referenceBase64 = cloned.reference_wav_base64;
    let finalAnalysis = cloned.analysis;

    for (let i = 1; i < uploadedFiles.length; i++) {
      const merged = await appendSampleWithWorker({
        file: uploadedFiles[i],
        existingSampleBase64: referenceBase64,
        mode: "append",
      });
      referenceBase64 = merged.reference_wav_base64;
      finalAnalysis = merged.analysis;
    }

    const voiceId = `clone_${crypto.randomBytes(6).toString("hex")}`;
    const sampleAudioKey = `voice-samples/${auth.workspace.id}/${voiceId}.wav`;
    const wavBuf = Buffer.from(referenceBase64, "base64");
    await putAudioObject(sampleAudioKey, wavBuf, "audio/wav");

    const languageLabel =
      language === "hi"
        ? "Hindi"
        : language === "en-in"
          ? "English (India)"
          : language === "multilingual"
            ? "Multilingual (EN + HI)"
            : "English";

    const [created] = await db
      .insert(voices)
      .values({
        id: voiceId,
        workspaceId: auth.workspace.id,
        name,
        description:
          description ||
          `Instant cloned voice (${finalAnalysis.duration_sec}s sample, ${finalAnalysis.snr_db} dB SNR).`,
        language,
        languageLabel,
        accent,
        gender,
        age: "adult",
        useCase,
        providerVoice: cloned.provider_voice,
        isCustom: true,
        isPublic: false,
        previewText: `Hello, this is ${name}, cloned inside VoxStudio.`,
        sampleAudioKey,
        qualityScore: finalAnalysis.quality_score,
        consentVerified: true,
        tags: ["cloned", "custom", language],
      })
      .returning();

    return NextResponse.json(
      {
        voice: {
          ...created,
          sampleAudioUrl: `/api/audio/${sampleAudioKey}`,
        },
        analysis: finalAnalysis,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Voice cloning failed" },
      { status: 400 }
    );
  }
}
