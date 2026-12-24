import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, isNull, or } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { generations, mediaJobs, voices } from "@/db/schema";
import { callWorkerForm, callWorkerJson, synthesizeWithWorker } from "@/lib/ai-worker";
import { getAuthContext } from "@/lib/auth";
import { creditWorkspace, debitWorkspaceCredits, InsufficientCreditsError } from "@/lib/credits";
import { getAudioObject, putAudioObject } from "@/lib/storage";

interface WorkerAudioResponse {
  audio_base64: string;
  content_type: string;
  format: "mp3" | "wav";
  duration_ms: number;
  waveform_peaks: number[];
}

async function resolveVoiceForWorkspace(voiceId: string, workspaceId: string) {
  const [voice] = await db
    .select()
    .from(voices)
    .where(
      and(
        eq(voices.id, voiceId),
        or(isNull(voices.workspaceId), eq(voices.workspaceId, workspaceId))
      )
    )
    .limit(1);
  if (!voice) return null;
  let sampleAudioBase64: string | null = null;
  if (voice.isCustom && voice.sampleAudioKey) {
    const buf = await getAudioObject(voice.sampleAudioKey);
    if (buf) sampleAudioBase64 = buf.toString("base64");
  }
  return { voice, sampleAudioBase64 };
}

export async function POST(req: Request) {
  let reservedWorkspaceId = "";
  let reservedUserId = "";
  let reservedCredits = 0;

  try {
    await ensureDatabaseInitialized();
    const auth = await getAuthContext();
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const contentType = req.headers.get("content-type") || "";
    const jobId = crypto.randomUUID();

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const tool = String(form.get("tool") || "");
      const file = form.get("file");

      if (tool === "isolator") {
        if (!(file instanceof File)) {
          return NextResponse.json({ error: "Audio file is required." }, { status: 400 });
        }
        reservedCredits = 100;
        reservedWorkspaceId = auth.workspace.id;
        reservedUserId = auth.user.id;
        const bal = await debitWorkspaceCredits({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          amount: reservedCredits,
          type: "tts_debit",
          description: `Voice Isolator (${file.name})`,
        });

        const wf = new FormData();
        wf.append("file", file, file.name);
        const out = await callWorkerForm<WorkerAudioResponse>("/tools/voice-isolator", wf);
        const key = `tools/isolator/${auth.workspace.id}/${jobId}.mp3`;
        await putAudioObject(key, Buffer.from(out.audio_base64, "base64"), "audio/mpeg");

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool: "isolator",
            title: file.name || "Isolated Vocals",
            outputKey: key,
            outputFormat: "mp3",
            durationMs: out.duration_ms,
            creditsUsed: reservedCredits,
            waveformPeaks: out.waveform_peaks,
          })
          .returning();

        return NextResponse.json({
          job: { ...job, outputUrl: `/api/audio/${key}` },
          creditBalance: bal,
        });
      }

      if (tool === "stt") {
        if (!(file instanceof File)) {
          return NextResponse.json({ error: "Audio/Video file is required." }, { status: 400 });
        }
        const language = String(form.get("language") || "auto");
        reservedCredits = 100;
        reservedWorkspaceId = auth.workspace.id;
        reservedUserId = auth.user.id;
        const bal = await debitWorkspaceCredits({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          amount: reservedCredits,
          type: "tts_debit",
          description: `Speech to Text (${file.name})`,
        });

        const wf = new FormData();
        wf.append("file", file, file.name);
        wf.append("language", language);
        const stt = await callWorkerForm<{
          language: string;
          language_probability: number;
          duration_sec: number;
          text: string;
          segments: Array<{ id: number; start: number; end: number; text: string }>;
        }>("/tools/speech-to-text", wf);

        const ext = (file.name || "audio.webm").split(".").pop()?.toLowerCase() || "webm";
        const sourceKey = `tools/stt/${auth.workspace.id}/${jobId}.${ext}`;
        await putAudioObject(
          sourceKey,
          Buffer.from(await file.arrayBuffer()),
          file.type || "audio/webm"
        );

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool: "stt",
            title: file.name || "Transcript",
            prompt: stt.text,
            outputKey: sourceKey,
            outputFormat: ext,
            durationMs: Math.round(stt.duration_sec * 1000),
            creditsUsed: reservedCredits,
            metadata: stt,
          })
          .returning();

        return NextResponse.json({
          job: { ...job, outputUrl: `/api/audio/${sourceKey}` },
          transcript: stt,
          creditBalance: bal,
        });
      }

      if (tool === "changer") {
        if (!(file instanceof File)) {
          return NextResponse.json({ error: "Audio recording/file is required." }, { status: 400 });
        }
        const voiceId = String(form.get("voiceId") || "aria-en");
        const language = String(form.get("language") || "auto");
        const resolved = await resolveVoiceForWorkspace(voiceId, auth.workspace.id);
        if (!resolved) {
          return NextResponse.json({ error: "Target voice not found." }, { status: 404 });
        }

        reservedCredits = 150;
        reservedWorkspaceId = auth.workspace.id;
        reservedUserId = auth.user.id;
        const bal = await debitWorkspaceCredits({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          amount: reservedCredits,
          type: "tts_debit",
          description: `Voice Changer → ${resolved.voice.name}`,
        });

        const wf = new FormData();
        wf.append("file", file, file.name);
        wf.append("voice_id", resolved.voice.id);
        wf.append("provider_voice", resolved.voice.providerVoice);
        wf.append("language", language);
        wf.append("gender", resolved.voice.gender);
        if (resolved.sampleAudioBase64) {
          wf.append("sample_audio_base64", resolved.sampleAudioBase64);
        }

        const out = await callWorkerForm<
          WorkerAudioResponse & { transcript: string; detected_language: string; provider_used: string }
        >("/tools/voice-changer", wf);

        const key = `tools/changer/${auth.workspace.id}/${jobId}.mp3`;
        await putAudioObject(key, Buffer.from(out.audio_base64, "base64"), "audio/mpeg");

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool: "changer",
            title: `${file.name} → ${resolved.voice.name}`,
            prompt: out.transcript,
            outputKey: key,
            outputFormat: "mp3",
            durationMs: out.duration_ms,
            creditsUsed: reservedCredits,
            waveformPeaks: out.waveform_peaks,
            metadata: {
              voiceName: resolved.voice.name,
              detectedLanguage: out.detected_language,
              providerUsed: out.provider_used,
            },
          })
          .returning();

        return NextResponse.json({
          job: { ...job, outputUrl: `/api/audio/${key}` },
          creditBalance: bal,
        });
      }

      if (tool === "dubbing") {
        if (!(file instanceof File)) {
          return NextResponse.json({ error: "Source audio or video file is required." }, { status: 400 });
        }
        const targetLanguage = String(form.get("targetLanguage") || "hi");
        const voiceId = String(form.get("voiceId") || "swara-hi");
        const resolved = await resolveVoiceForWorkspace(voiceId, auth.workspace.id);
        if (!resolved) {
          return NextResponse.json({ error: "Target voice not found." }, { status: 404 });
        }

        reservedCredits = 250;
        reservedWorkspaceId = auth.workspace.id;
        reservedUserId = auth.user.id;
        const bal = await debitWorkspaceCredits({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          amount: reservedCredits,
          type: "tts_debit",
          description: `AI Dubbing (${file.name} → ${targetLanguage})`,
        });

        const wf = new FormData();
        wf.append("file", file, file.name);
        wf.append("target_language", targetLanguage);
        wf.append("voice_id", resolved.voice.id);
        wf.append("provider_voice", resolved.voice.providerVoice);
        wf.append("gender", resolved.voice.gender);
        if (resolved.sampleAudioBase64) {
          wf.append("sample_audio_base64", resolved.sampleAudioBase64);
        }

        const out = await callWorkerForm<{
          source_language: string;
          target_language: string;
          source_text: string;
          translated_text: string;
          provider_used: string;
          audio_base64: string;
          video_base64?: string | null;
          duration_ms: number;
          waveform_peaks: number[];
        }>("/tools/dubbing", wf, 240000);

        const ext = out.video_base64 ? "mp4" : "mp3";
        const key = `tools/dubbing/${auth.workspace.id}/${jobId}.${ext}`;
        const rawBytes = Buffer.from(out.video_base64 || out.audio_base64, "base64");
        await putAudioObject(key, rawBytes, out.video_base64 ? "video/mp4" : "audio/mpeg");

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool: "dubbing",
            title: `${file.name} (${targetLanguage.toUpperCase()})`,
            prompt: out.translated_text,
            outputKey: key,
            outputFormat: ext,
            durationMs: out.duration_ms,
            creditsUsed: reservedCredits,
            waveformPeaks: out.waveform_peaks,
            metadata: {
              sourceLanguage: out.source_language,
              targetLanguage: out.target_language,
              sourceText: out.source_text,
              translatedText: out.translated_text,
              voiceName: resolved.voice.name,
            },
          })
          .returning();

        return NextResponse.json({
          job: { ...job, outputUrl: `/api/audio/${key}` },
          creditBalance: bal,
        });
      }

      if (tool === "video") {
        const title = String(form.get("title") || "Audiogram Video").trim();
        const text = String(form.get("text") || "").trim();
        const voiceId = String(form.get("voiceId") || "aria-en");
        const image = form.get("image");
        if (!text) {
          return NextResponse.json({ error: "Voiceover script text is required." }, { status: 400 });
        }
        const resolved = await resolveVoiceForWorkspace(voiceId, auth.workspace.id);
        if (!resolved) {
          return NextResponse.json({ error: "Voice not found." }, { status: 404 });
        }

        reservedCredits = Math.max(100, text.length);
        reservedWorkspaceId = auth.workspace.id;
        reservedUserId = auth.user.id;
        const bal = await debitWorkspaceCredits({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          amount: reservedCredits,
          type: "tts_debit",
          description: `Image & Video render (${title})`,
        });

        const ttsOut = await synthesizeWithWorker({
          text,
          voiceId: resolved.voice.id,
          providerVoice: resolved.voice.providerVoice,
          language: resolved.voice.language,
          format: "mp3",
          speed: 1.0,
          stability: 0.5,
          similarity: 0.75,
          style: 0.25,
          emotion: "neutral",
          gender: resolved.voice.gender,
          sampleAudioBase64: resolved.sampleAudioBase64,
        });

        const vf = new FormData();
        vf.append("audio_base64", ttsOut.audioBuffer.toString("base64"));
        vf.append("audio_ext", "mp3");
        if (image instanceof File && image.size > 0) {
          vf.append("image", image, image.name);
        }

        const vidOut = await callWorkerForm<{ video_base64: string }>("/tools/audiogram-video", vf, 240000);
        const key = `tools/video/${auth.workspace.id}/${jobId}.mp4`;
        await putAudioObject(key, Buffer.from(vidOut.video_base64, "base64"), "video/mp4");

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool: "video",
            title,
            prompt: text,
            outputKey: key,
            outputFormat: "mp4",
            durationMs: ttsOut.durationMs,
            creditsUsed: reservedCredits,
            waveformPeaks: ttsOut.waveformPeaks,
            metadata: { voiceName: resolved.voice.name },
          })
          .returning();

        return NextResponse.json({
          job: { ...job, outputUrl: `/api/audio/${key}` },
          creditBalance: bal,
        });
      }

      if (tool === "avatar") {
        const name = String(form.get("name") || "").trim();
        const image = form.get("image");
        if (name.length < 2 || !(image instanceof File) || image.size === 0) {
          return NextResponse.json({ error: "Avatar name and portrait image are required." }, { status: 400 });
        }
        const ext = (image.name || "avatar.png").split(".").pop()?.toLowerCase() || "png";
        const safeExt = ["png", "jpg", "jpeg"].includes(ext) ? ext : "png";
        const key = `tools/avatars/${auth.workspace.id}/${jobId}.${safeExt}`;
        const buf = Buffer.from(await image.arrayBuffer());
        await putAudioObject(key, buf, safeExt === "png" ? "image/png" : "image/jpeg");

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool: "avatar",
            title: name,
            outputKey: key,
            outputFormat: safeExt,
          })
          .returning();

        return NextResponse.json({ job: { ...job, outputUrl: `/api/audio/${key}` } }, { status: 201 });
      }

      if (tool === "brand_kit") {
        const name = String(form.get("name") || "").trim();
        const primaryColor = String(form.get("primaryColor") || "#4f46e5").trim();
        const accentColor = String(form.get("accentColor") || "#0f172a").trim();
        const logo = form.get("logo");
        if (name.length < 2) {
          return NextResponse.json({ error: "Brand kit name is required." }, { status: 400 });
        }
        let logoKey: string | null = null;
        if (logo instanceof File && logo.size > 0) {
          const ext = (logo.name || "logo.png").split(".").pop()?.toLowerCase() || "png";
          const safeExt = ["png", "jpg", "jpeg"].includes(ext) ? ext : "png";
          logoKey = `tools/brand-kits/${auth.workspace.id}/${jobId}.${safeExt}`;
          await putAudioObject(
            logoKey,
            Buffer.from(await logo.arrayBuffer()),
            safeExt === "png" ? "image/png" : "image/jpeg"
          );
        }

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool: "brand_kit",
            title: name,
            outputKey: logoKey,
            outputFormat: "png",
            metadata: { primaryColor, accentColor },
          })
          .returning();

        return NextResponse.json(
          { job: { ...job, outputUrl: logoKey ? `/api/audio/${logoKey}` : null } },
          { status: 201 }
        );
      }

      if (tool === "image_gen") {
        const prompt = String(form.get("prompt") || "").trim();
        const aspectRatio = String(form.get("aspectRatio") || "16:9");
        const brandKitId = String(form.get("brandKitId") || "");
        const refImage = form.get("refImage");
        if (!prompt) {
          return NextResponse.json({ error: "Image prompt is required." }, { status: 400 });
        }

        let primaryHex = "#4f46e5";
        let accentHex = "#0f172a";
        let brandName = "";
        let logoBuf: Buffer | null = null;
        if (brandKitId) {
          const [bk] = await db
            .select()
            .from(mediaJobs)
            .where(and(eq(mediaJobs.id, brandKitId), eq(mediaJobs.workspaceId, auth.workspace.id)))
            .limit(1);
          if (bk) {
            brandName = bk.title;
            primaryHex = String(bk.metadata?.primaryColor || primaryHex);
            accentHex = String(bk.metadata?.accentColor || accentHex);
            if (bk.outputKey) logoBuf = await getAudioObject(bk.outputKey);
          }
        }

        reservedCredits = 80;
        reservedWorkspaceId = auth.workspace.id;
        reservedUserId = auth.user.id;
        const bal = await debitWorkspaceCredits({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          amount: reservedCredits,
          type: "tts_debit",
          description: `Image generation (${prompt.slice(0, 35)})`,
        });

        const wf = new FormData();
        wf.append("prompt", prompt);
        wf.append("aspect_ratio", aspectRatio);
        wf.append("primary_hex", primaryHex);
        wf.append("accent_hex", accentHex);
        wf.append("brand_name", brandName);
        if (refImage instanceof File && refImage.size > 0) wf.append("ref_image", refImage, refImage.name);
        if (logoBuf) wf.append("logo", new Blob([new Uint8Array(logoBuf)], { type: "image/png" }), "logo.png");

        const out = await callWorkerForm<{ image_base64: string }>("/tools/image-generate", wf);
        const key = `tools/image_gen/${auth.workspace.id}/${jobId}.png`;
        await putAudioObject(key, Buffer.from(out.image_base64, "base64"), "image/png");

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool: "image_gen",
            title: prompt.slice(0, 60),
            prompt,
            outputKey: key,
            outputFormat: "png",
            creditsUsed: reservedCredits,
            metadata: { modality: "image", aspectRatio, brandName },
          })
          .returning();

        return NextResponse.json({ job: { ...job, outputUrl: `/api/audio/${key}` }, creditBalance: bal });
      }

      if (tool === "video_gen" || tool === "lipsync") {
        const prompt = String(form.get("prompt") || "").trim() || "VoxStudio Video";
        const durationSec = Math.max(2, Math.min(15, Number(form.get("durationSec") || 5)));
        const aspectRatio = String(form.get("aspectRatio") || "16:9");
        const resolution = String(form.get("resolution") || "720p");
        const audioEnabled = String(form.get("audioEnabled") || "true") === "true";
        const voiceId = String(form.get("voiceId") || "aria-en");
        const brandKitId = String(form.get("brandKitId") || "");
        const avatarId = String(form.get("avatarId") || "");
        const startFrame = form.get("startFrame");
        const endFrame = form.get("endFrame");
        const audioRef = form.get("audioRef");

        let primaryHex = "#4f46e5";
        let accentHex = "#0f172a";
        let brandName = "";
        if (brandKitId) {
          const [bk] = await db
            .select()
            .from(mediaJobs)
            .where(and(eq(mediaJobs.id, brandKitId), eq(mediaJobs.workspaceId, auth.workspace.id)))
            .limit(1);
          if (bk) {
            brandName = bk.title;
            primaryHex = String(bk.metadata?.primaryColor || primaryHex);
            accentHex = String(bk.metadata?.accentColor || accentHex);
          }
        }

        let avatarBuf: Buffer | null = null;
        if (avatarId) {
          const [av] = await db
            .select()
            .from(mediaJobs)
            .where(and(eq(mediaJobs.id, avatarId), eq(mediaJobs.workspaceId, auth.workspace.id)))
            .limit(1);
          if (av?.outputKey) avatarBuf = await getAudioObject(av.outputKey);
        }

        reservedCredits = tool === "lipsync" ? 180 : 150;
        reservedWorkspaceId = auth.workspace.id;
        reservedUserId = auth.user.id;
        const bal = await debitWorkspaceCredits({
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          amount: reservedCredits,
          type: "tts_debit",
          description: `${tool === "lipsync" ? "Lip sync" : "Video"} generation (${prompt.slice(0, 35)})`,
        });

        let audioBase64 = "";
        if ((audioEnabled || tool === "lipsync") && !(audioRef instanceof File && audioRef.size > 0)) {
          const resolved = await resolveVoiceForWorkspace(voiceId, auth.workspace.id);
          if (resolved) {
            const tts = await synthesizeWithWorker({
              text: prompt,
              voiceId: resolved.voice.id,
              providerVoice: resolved.voice.providerVoice,
              language: /[\u0900-\u097F]/.test(prompt) ? "hi" : resolved.voice.language,
              format: "mp3",
              speed: 1.0,
              stability: 0.5,
              similarity: 0.75,
              style: 0.25,
              emotion: "neutral",
              gender: resolved.voice.gender,
              sampleAudioBase64: resolved.sampleAudioBase64,
            });
            audioBase64 = tts.audioBuffer.toString("base64");
          }
        }

        const wf = new FormData();
        wf.append("prompt", prompt);
        wf.append("duration_sec", String(durationSec));
        wf.append("aspect_ratio", aspectRatio);
        wf.append("resolution", resolution);
        wf.append("primary_hex", primaryHex);
        wf.append("accent_hex", accentHex);
        wf.append("brand_name", brandName);
        if (startFrame instanceof File && startFrame.size > 0) {
          wf.append("start_frame", startFrame, startFrame.name);
        } else if (avatarBuf) {
          wf.append("start_frame", new Blob([new Uint8Array(avatarBuf)], { type: "image/png" }), "avatar.png");
        }
        if (endFrame instanceof File && endFrame.size > 0) {
          wf.append("end_frame", endFrame, endFrame.name);
        }
        if (audioRef instanceof File && audioRef.size > 0) {
          wf.append("audio", audioRef, audioRef.name);
        } else if (audioBase64) {
          wf.append("audio_base64", audioBase64);
        }

        const out = await callWorkerForm<{ video_base64: string }>("/tools/video-generate", wf, 240000);
        const key = `tools/${tool}/${auth.workspace.id}/${jobId}.mp4`;
        await putAudioObject(key, Buffer.from(out.video_base64, "base64"), "video/mp4");

        const [job] = await db
          .insert(mediaJobs)
          .values({
            id: jobId,
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            tool,
            title: prompt.slice(0, 60),
            prompt,
            outputKey: key,
            outputFormat: "mp4",
            durationMs: Math.round(durationSec * 1000),
            creditsUsed: reservedCredits,
            metadata: {
              modality: tool === "lipsync" ? "lipsync" : "video",
              aspectRatio,
              resolution,
              brandName,
            },
          })
          .returning();

        return NextResponse.json({ job: { ...job, outputUrl: `/api/audio/${key}` }, creditBalance: bal });
      }

      return NextResponse.json({ error: `Unsupported multipart tool: ${tool}` }, { status: 400 });
    }

    // JSON tools
    const body = (await req.json()) as Record<string, unknown>;
    const tool = String(body.tool || "");

    if (tool === "sfx") {
      const prompt = String(body.prompt || "").trim();
      const durationSec = Math.max(1, Math.min(15, Number(body.durationSec ?? 4)));
      const looping = Boolean(body.looping);
      if (prompt.length < 2) {
        return NextResponse.json({ error: "Describe a sound effect prompt." }, { status: 400 });
      }
      reservedCredits = Math.round(durationSec * 20);
      reservedWorkspaceId = auth.workspace.id;
      reservedUserId = auth.user.id;
      const bal = await debitWorkspaceCredits({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        amount: reservedCredits,
        type: "tts_debit",
        description: `Sound Effect (${prompt.slice(0, 40)})`,
      });

      const out = await callWorkerJson<WorkerAudioResponse>("/tools/sound-effects", {
        prompt,
        duration_sec: durationSec,
        looping,
      });

      const key = `tools/sfx/${auth.workspace.id}/${jobId}.mp3`;
      await putAudioObject(key, Buffer.from(out.audio_base64, "base64"), "audio/mpeg");

      const [job] = await db
        .insert(mediaJobs)
        .values({
          id: jobId,
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          tool: "sfx",
          title: prompt,
          prompt,
          outputKey: key,
          outputFormat: "mp3",
          durationMs: out.duration_ms,
          creditsUsed: reservedCredits,
          waveformPeaks: out.waveform_peaks,
          metadata: { looping, durationSec },
        })
        .returning();

      return NextResponse.json({
        job: { ...job, outputUrl: `/api/audio/${key}` },
        creditBalance: bal,
      });
    }

    if (tool === "music") {
      const prompt = String(body.prompt || "").trim();
      const durationSec = Math.max(4, Math.min(45, Number(body.durationSec ?? 16)));
      const bpm = Math.max(65, Math.min(170, Number(body.bpm ?? 120)));
      if (prompt.length < 2) {
        return NextResponse.json({ error: "Describe the music track prompt." }, { status: 400 });
      }
      reservedCredits = Math.round(durationSec * 25);
      reservedWorkspaceId = auth.workspace.id;
      reservedUserId = auth.user.id;
      const bal = await debitWorkspaceCredits({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        amount: reservedCredits,
        type: "tts_debit",
        description: `Music (${bpm} BPM)`,
      });

      const out = await callWorkerJson<WorkerAudioResponse>("/tools/music", {
        prompt,
        duration_sec: durationSec,
        bpm,
      });

      const key = `tools/music/${auth.workspace.id}/${jobId}.mp3`;
      await putAudioObject(key, Buffer.from(out.audio_base64, "base64"), "audio/mpeg");

      const [job] = await db
        .insert(mediaJobs)
        .values({
          id: jobId,
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          tool: "music",
          title: prompt,
          prompt,
          outputKey: key,
          outputFormat: "mp3",
          durationMs: out.duration_ms,
          creditsUsed: reservedCredits,
          waveformPeaks: out.waveform_peaks,
          metadata: { bpm, durationSec },
        })
        .returning();

      return NextResponse.json({
        job: { ...job, outputUrl: `/api/audio/${key}` },
        creditBalance: bal,
      });
    }

    if (tool === "voice_design") {
      const name = String(body.name || "").trim();
      const description = String(body.description || "").trim();
      const language = String(body.language || "en");
      const gender = String(body.gender || "female");
      const accent = String(body.accent || "British");
      const useCase = String(body.useCase || "narration");
      const previewText =
        String(body.previewText || "").trim() ||
        `Hello! I am ${name || "your custom designed voice"}, ready for narration and studio dialogue.`;

      if (name.length < 2) {
        return NextResponse.json({ error: "Voice name must be at least 2 characters." }, { status: 400 });
      }

      const voiceId = `design_${crypto.randomBytes(6).toString("hex")}`;
      const providerVoice =
        language === "hi"
          ? gender === "male"
            ? "madhur-hi"
            : "swara-hi"
          : language === "en-in"
            ? gender === "male"
              ? "prabhat-in"
              : "neerja-in"
            : accent === "British"
              ? gender === "male"
                ? "ryan-uk"
                : "sonia-uk"
              : gender === "male"
                ? "andrew-en"
                : "aria-en";

      const synth = await synthesizeWithWorker({
        text: previewText,
        voiceId,
        providerVoice,
        language,
        format: "wav",
        speed: 1.0,
        stability: 0.5,
        similarity: 0.75,
        style: 0.3,
        emotion: String(body.emotion || "warm"),
        gender,
      });

      const sampleAudioKey = `voice-samples/${auth.workspace.id}/${voiceId}.wav`;
      await putAudioObject(sampleAudioKey, synth.audioBuffer, "audio/wav");

      const languageLabel =
        language === "hi"
          ? "Hindi"
          : language === "en-in"
            ? "English (India)"
            : "English";

      const [created] = await db
        .insert(voices)
        .values({
          id: voiceId,
          workspaceId: auth.workspace.id,
          name,
          description: description || `Designed voice (${accent}, ${gender}, ${useCase}).`,
          language,
          languageLabel,
          accent,
          gender,
          useCase,
          providerVoice,
          isCustom: true,
          isPublic: false,
          previewText,
          sampleAudioKey,
          qualityScore: 95,
          consentVerified: true,
          tags: ["designed", accent.toLowerCase(), language],
        })
        .returning();

      return NextResponse.json(
        {
          voice: { ...created, sampleAudioUrl: `/api/audio/${sampleAudioKey}` },
        },
        { status: 201 }
      );
    }

    if (tool === "tts_multi") {
      const blocks = Array.isArray(body.blocks)
        ? (body.blocks as Array<{ voiceId?: string; text?: string; emotion?: string }>)
        : [];
      const cleanBlocks = blocks.filter((b) => (b.text || "").trim().length > 0);
      if (cleanBlocks.length === 0) {
        return NextResponse.json({ error: "Add at least one speaker line." }, { status: 400 });
      }

      const totalChars = cleanBlocks.reduce((acc, b) => acc + (b.text || "").trim().length, 0);
      reservedCredits = Math.max(1, totalChars);
      reservedWorkspaceId = auth.workspace.id;
      reservedUserId = auth.user.id;
      const bal = await debitWorkspaceCredits({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        amount: reservedCredits,
        type: "tts_debit",
        description: `Multi-speaker dialogue (${cleanBlocks.length} lines)`,
      });

      const renderedClips: Array<{ audio_base64: string; ext: string }> = [];
      for (const block of cleanBlocks) {
        const resolved = await resolveVoiceForWorkspace(block.voiceId || "aria-en", auth.workspace.id);
        if (!resolved) {
          throw new Error(`Voice '${block.voiceId}' not found.`);
        }
        const clip = await synthesizeWithWorker({
          text: (block.text || "").trim(),
          voiceId: resolved.voice.id,
          providerVoice: resolved.voice.providerVoice,
          language: /[\u0900-\u097F]/.test(block.text || "") ? "hi" : resolved.voice.language,
          format: "mp3",
          speed: 1.0,
          stability: 0.5,
          similarity: 0.75,
          style: 0.25,
          emotion: block.emotion || "neutral",
          gender: resolved.voice.gender,
          sampleAudioBase64: resolved.sampleAudioBase64,
        });
        renderedClips.push({ audio_base64: clip.audioBuffer.toString("base64"), ext: "mp3" });
      }

      const merged = await callWorkerJson<WorkerAudioResponse>("/tools/concat", {
        clips: renderedClips,
        output_format: "mp3",
        gap_sec: 0.35,
      });

      const genId = crypto.randomUUID();
      const audioKey = `generations/${auth.workspace.id}/${genId}.mp3`;
      await putAudioObject(audioKey, Buffer.from(merged.audio_base64, "base64"), "audio/mpeg");

      const [generation] = await db
        .insert(generations)
        .values({
          id: genId,
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          voiceId: cleanBlocks[0].voiceId || "aria-en",
          voiceName: `Multi-Speaker (${cleanBlocks.length} lines)`,
          text: cleanBlocks.map((b) => b.text?.trim()).join(" / "),
          characterCount: totalChars,
          creditsUsed: reservedCredits,
          language: "multilingual",
          format: "mp3",
          providerUsed: "hybrid_multi",
          audioKey,
          durationMs: merged.duration_ms,
          waveformPeaks: merged.waveform_peaks,
        })
        .returning();

      return NextResponse.json({
        generation: { ...generation, audioUrl: `/api/audio/${audioKey}` },
        creditBalance: bal,
      });
    }

    if (tool === "production" || tool === "ads") {
      const title = String(body.title || (tool === "ads" ? "Ad Spot" : "Mixed Production")).trim();
      const voiceText = String(body.voiceText || "").trim();
      const voiceId = String(body.voiceId || "aria-en");
      const musicPrompt = String(body.musicPrompt || "Upbeat modern commercial background beat").trim();
      const sfxPrompt = String(body.sfxPrompt || "").trim();
      const musicVolume = Math.max(0.05, Math.min(1.0, Number(body.musicVolume ?? 0.28)));
      const bpm = Math.max(70, Math.min(165, Number(body.bpm ?? 118)));

      if (!voiceText) {
        return NextResponse.json({ error: "Voiceover script text is required." }, { status: 400 });
      }
      const resolved = await resolveVoiceForWorkspace(voiceId, auth.workspace.id);
      if (!resolved) {
        return NextResponse.json({ error: "Voice not found." }, { status: 404 });
      }

      reservedCredits = Math.max(200, voiceText.length + 150);
      reservedWorkspaceId = auth.workspace.id;
      reservedUserId = auth.user.id;
      const bal = await debitWorkspaceCredits({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        amount: reservedCredits,
        type: "tts_debit",
        description: `${tool === "ads" ? "Ads Engine" : "Productions"} mix (${title})`,
      });

      const voiceOut = await synthesizeWithWorker({
        text: voiceText,
        voiceId: resolved.voice.id,
        providerVoice: resolved.voice.providerVoice,
        language: /[\u0900-\u097F]/.test(voiceText) ? "hi" : resolved.voice.language,
        format: "mp3",
        speed: 1.0,
        stability: 0.5,
        similarity: 0.75,
        style: 0.25,
        emotion: "warm",
        gender: resolved.voice.gender,
        sampleAudioBase64: resolved.sampleAudioBase64,
      });

      const musicDurationSec = Math.max(8, Math.min(45, Math.ceil(voiceOut.durationMs / 1000) + 2));
      const musicOut = await callWorkerJson<WorkerAudioResponse>("/tools/music", {
        prompt: musicPrompt,
        duration_sec: musicDurationSec,
        bpm,
      });

      const tracks = [
        {
          audio_base64: voiceOut.audioBuffer.toString("base64"),
          ext: "mp3",
          volume: 1.0,
          delay_sec: sfxPrompt ? 0.6 : 0.2,
        },
        {
          audio_base64: musicOut.audio_base64,
          ext: "mp3",
          volume: musicVolume,
          delay_sec: 0.0,
        },
      ];

      if (sfxPrompt) {
        const sfxOut = await callWorkerJson<WorkerAudioResponse>("/tools/sound-effects", {
          prompt: sfxPrompt,
          duration_sec: 2.0,
          looping: false,
        });
        tracks.push({
          audio_base64: sfxOut.audio_base64,
          ext: "mp3",
          volume: 0.65,
          delay_sec: 0.0,
        });
      }

      const mixed = await callWorkerJson<WorkerAudioResponse>("/tools/mix", {
        tracks,
        output_format: "mp3",
      });

      const key = `tools/${tool}/${auth.workspace.id}/${jobId}.mp3`;
      await putAudioObject(key, Buffer.from(mixed.audio_base64, "base64"), "audio/mpeg");

      const [job] = await db
        .insert(mediaJobs)
        .values({
          id: jobId,
          workspaceId: auth.workspace.id,
          userId: auth.user.id,
          tool,
          title,
          prompt: voiceText,
          outputKey: key,
          outputFormat: "mp3",
          durationMs: mixed.duration_ms,
          creditsUsed: reservedCredits,
          waveformPeaks: mixed.waveform_peaks,
          metadata: { musicPrompt, sfxPrompt, voiceName: resolved.voice.name },
        })
        .returning();

      return NextResponse.json({
        job: { ...job, outputUrl: `/api/audio/${key}` },
        creditBalance: bal,
      });
    }

    return NextResponse.json({ error: `Unsupported tool: ${tool}` }, { status: 400 });
  } catch (err) {
    if (reservedCredits > 0 && reservedWorkspaceId) {
      await creditWorkspace({
        workspaceId: reservedWorkspaceId,
        userId: reservedUserId || null,
        amount: reservedCredits,
        type: "refund",
        description: "Automatic refund for failed studio tool run",
      }).catch(() => {});
    }
    if (err instanceof InsufficientCreditsError) {
      return NextResponse.json(
        { error: err.message, required: err.required, available: err.available },
        { status: 402 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Tool execution failed" },
      { status: 500 }
    );
  }
}
