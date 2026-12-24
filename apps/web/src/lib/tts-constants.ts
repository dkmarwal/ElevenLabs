export const SIGNUP_BONUS_CREDITS = 10000;
export const DEMO_PLAYGROUND_MAX_CHARS = 350;
export const STUDIO_MAX_CHARS = 50000;

export function calculateCreditsForText(text: string): number {
  const trimmed = text.trim();
  return Math.max(1, trimmed.length);
}

export interface BillingPlan {
  id: string;
  name: string;
  credits: number;
  priceUsdCents: number;
  priceInrPaise: number;
  description: string;
  popular?: boolean;
  features: string[];
}

export const BILLING_PLANS: BillingPlan[] = [
  {
    id: "starter",
    name: "Starter",
    credits: 30000,
    priceUsdCents: 500,
    priceInrPaise: 44900,
    description: "For solo creators testing AI voiceovers & Hindi/English clips.",
    features: [
      "30,000 monthly characters (~30 mins audio)",
      "English & Hindi neural voice catalog",
      "Up to 3 instant custom voice clones",
      "MP3 & WAV studio normalization",
    ],
  },
  {
    id: "creator",
    name: "Creator",
    credits: 100000,
    priceUsdCents: 2200,
    priceInrPaise: 179900,
    description: "Built for YouTubers, podcasters, and indie product teams.",
    popular: true,
    features: [
      "100,000 monthly characters (~2 hrs audio)",
      "Commercial usage rights & 192 kbps MP3 / 44.1kHz WAV",
      "Up to 15 instant voice clones",
      "Developer REST API access",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    credits: 500000,
    priceUsdCents: 9900,
    priceInrPaise: 799900,
    description: "High-volume synthesis for SaaS products, studios, and APIs.",
    features: [
      "500,000 monthly characters (~10 hrs audio)",
      "Priority hybrid GPU/API queue",
      "Unlimited workspace API keys",
      "Stripe & Razorpay billing webhook ready",
    ],
  },
];

export const EMOTION_OPTIONS = [
  { id: "neutral", label: "Neutral" },
  { id: "warm", label: "Warm & Friendly" },
  { id: "cheerful", label: "Cheerful" },
  { id: "excited", label: "Energetic" },
  { id: "calm", label: "Calm & Documentary" },
  { id: "serious", label: "Serious & News" },
  { id: "deep", label: "Deep & Resonant" },
  { id: "emotional", label: "Emotional & Heartfelt" },
  { id: "deep_emotional", label: "Deep, Emotional" },
  { id: "inspirational", label: "Inspirational & Cinematic" },
] as const;
