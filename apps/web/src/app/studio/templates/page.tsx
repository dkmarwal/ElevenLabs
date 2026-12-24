import Link from "next/link";
import { ArrowRight, BookOpen, Clapperboard, LayoutTemplate, Megaphone, Radio, Volume2 } from "lucide-react";

const TEMPLATES = [
  {
    title: "YouTube Explainer Narration",
    category: "Speech Studio",
    description: "Crisp Indian English presenter script ready for product tutorials and SaaS walkthroughs.",
    href: `/studio?voiceId=neerja-in&text=${encodeURIComponent(
      "Welcome back! In the next three minutes, we will walk through how to automate your entire voice workflow locally."
    )}`,
    icon: Volume2,
  },
  {
    title: "Hindi Storytelling Reel",
    category: "Speech Studio",
    description: "Expressive Hindi voiceover template tuned for shorts, reels, and motivational clips.",
    href: `/studio?voiceId=swara-hi&text=${encodeURIComponent(
      "नमस्ते दोस्तों! आज की कहानी हमें सिखाती है कि छोटे कदम भी बड़े बदलाव ला सकते हैं।"
    )}`,
    icon: Volume2,
  },
  {
    title: "Podcast Intro Mix",
    category: "Productions",
    description: "Combine a warm host intro, swoosh sound effect, and 120 BPM upbeat music bed.",
    href: "/studio/productions",
    icon: Clapperboard,
  },
  {
    title: "Chaptered Audiobook",
    category: "Audiobooks",
    description: "Structure multi-chapter narration with per-chapter voices and one-click full book compilation.",
    href: "/studio/audiobooks",
    icon: BookOpen,
  },
  {
    title: "30-Second Commercial Spot",
    category: "Ads Engine",
    description: "High-energy voiceover mixed with commercial pop backing music and riser SFX.",
    href: "/studio/ads-engine",
    icon: Megaphone,
  },
  {
    title: "Blog Post Audio Widget",
    category: "Audio Native",
    description: "Turn any article into an embeddable audio player with copy-ready iframe code.",
    href: "/studio/audio-native",
    icon: Radio,
  },
];

export default function TemplatesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
          <LayoutTemplate className="h-4 w-4" />
          <span>Workflow Templates</span>
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">Templates</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Start faster with curated scripts and multi-track presets across VoxStudio tools.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TEMPLATES.map((tpl) => {
          const Icon = tpl.icon;
          return (
            <div
              key={tpl.title}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111116] p-5 transition hover:border-indigo-500/40"
            >
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="rounded-lg bg-white/5 px-2.5 py-1 text-[11px] text-zinc-400">
                    {tpl.category}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-white">{tpl.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">{tpl.description}</p>
              </div>

              <Link
                href={tpl.href}
                className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200"
              >
                <span>Use Template</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
