import { eq } from "drizzle-orm";
import { db, ensureDatabaseInitialized } from "@/db";
import { audioNativeWidgets } from "@/db/schema";

export default async function EmbedWidgetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await ensureDatabaseInitialized();
  const { id } = await params;
  const [widget] = await db
    .select()
    .from(audioNativeWidgets)
    .where(eq(audioNativeWidgets.id, id))
    .limit(1);

  if (!widget) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-sm text-zinc-400">
        Audio Native widget not found.
      </div>
    );
  }

  const isLight = widget.theme === "light";

  return (
    <div
      className={`flex min-h-screen items-center justify-center p-4 ${
        isLight ? "bg-zinc-100 text-zinc-900" : "bg-[#0e0e14] text-zinc-100"
      }`}
    >
      <div
        className={`w-full max-w-xl rounded-2xl border p-4 shadow-lg ${
          isLight ? "border-zinc-300 bg-white" : "border-white/10 bg-[#15151d]"
        }`}
      >
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold">{widget.title}</span>
          <span className={isLight ? "text-zinc-500" : "text-zinc-400"}>Powered by VoxStudio</span>
        </div>
        <audio controls src={`/api/audio/${widget.audioKey}`} className="w-full" />
      </div>
    </div>
  );
}
