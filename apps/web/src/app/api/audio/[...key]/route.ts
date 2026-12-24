import { NextResponse } from "next/server";
import { getAudioObject } from "@/lib/storage";

export async function GET(
  req: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  try {
    const { key } = await context.params;
    const objectKey = key.join("/");
    const data = await getAudioObject(objectKey);

    if (!data) {
      return NextResponse.json({ error: "Audio clip not found" }, { status: 404 });
    }

    const lower = objectKey.toLowerCase();
    const isWav = lower.endsWith(".wav");
    const isMp4 = lower.endsWith(".mp4");
    const isWebm = lower.endsWith(".webm");
    const isPng = lower.endsWith(".png");
    const isJpg = lower.endsWith(".jpg") || lower.endsWith(".jpeg");
    const contentType = isMp4
      ? "video/mp4"
      : isWebm
        ? "audio/webm"
        : isPng
          ? "image/png"
          : isJpg
            ? "image/jpeg"
            : isWav
              ? "audio/wav"
              : "audio/mpeg";
    const url = new URL(req.url);
    const download = url.searchParams.get("download") === "1";
    const filename =
      objectKey.split("/").pop() ||
      (isMp4 ? "video.mp4" : isPng ? "image.png" : isWav ? "speech.wav" : "speech.mp3");

    const rangeHeader = req.headers.get("range");
    if (rangeHeader) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), data.length - 1) : data.length - 1;
        if (start >= 0 && start <= end && start < data.length) {
          const chunk = data.subarray(start, end + 1);
          return new NextResponse(new Uint8Array(chunk), {
            status: 206,
            headers: {
              "Content-Type": contentType,
              "Content-Range": `bytes ${start}-${end}/${data.length}`,
              "Accept-Ranges": "bytes",
              "Content-Length": String(chunk.length),
            },
          });
        }
      }
    }

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Length": String(data.length),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    };

    if (download) {
      headers["Content-Disposition"] = `attachment; filename="${filename}"`;
    }

    return new NextResponse(new Uint8Array(data), { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "Invalid audio key" }, { status: 400 });
  }
}
