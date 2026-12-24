import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

// Point PGlite at an isolated temp directory before importing DB modules
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "voxstudio-test-"));
process.env.DATABASE_URL = `pglite://${path.join(tempDir, "pgdata")}`;
process.env.LOCAL_STORAGE_DIR = path.join(tempDir, "audio");
process.env.AUTH_SECRET = "test_secret_32_characters_minimum_ok";

test("password hashing, session tokens, and API key hashing", async () => {
  const { hashPassword, verifyPassword, signSessionToken, verifySessionToken } = await import(
    "../auth"
  );
  const { generateApiKeyToken, hashApiKey } = await import("../api-keys");

  const hashed = hashPassword("super-secret-pass");
  assert.equal(verifyPassword("super-secret-pass", hashed), true);
  assert.equal(verifyPassword("wrong-pass", hashed), false);

  const token = signSessionToken({ userId: "u1", workspaceId: "w1" });
  const verified = verifySessionToken(token);
  assert.equal(verified?.userId, "u1");
  assert.equal(verified?.workspaceId, "w1");
  assert.equal(verifySessionToken(`${token}tampered`), null);

  const keyObj = generateApiKeyToken();
  assert.ok(keyObj.rawKey.startsWith("vx_live_"));
  assert.equal(hashApiKey(keyObj.rawKey), keyObj.keyHash);
});

test("Stripe and Razorpay webhook HMAC signature verification", async () => {
  const { verifyStripeWebhookSignature, verifyRazorpayWebhookSignature } = await import(
    "../billing"
  );

  const payload = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_1" } } });
  const stripeSecret = "whsec_test_123";
  const ts = "1700000000";
  const sig = crypto.createHmac("sha256", stripeSecret).update(`${ts}.${payload}`).digest("hex");
  assert.equal(verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, stripeSecret), true);
  assert.equal(verifyStripeWebhookSignature(payload, `t=${ts},v1=${"0".repeat(64)}`, stripeSecret), false);

  const rzpSecret = "rzp_secret_123";
  const rzpSig = crypto.createHmac("sha256", rzpSecret).update(payload).digest("hex");
  assert.equal(verifyRazorpayWebhookSignature(payload, rzpSig, rzpSecret), true);
  assert.equal(verifyRazorpayWebhookSignature(payload, "0".repeat(64), rzpSecret), false);
});

test("PGlite user workspace creation and atomic credit ledger", async () => {
  const { createUserWithWorkspace } = await import("../auth");
  const { debitWorkspaceCredits, creditWorkspace, InsufficientCreditsError } = await import(
    "../credits"
  );

  const { user, workspace } = await createUserWithWorkspace({
    email: "alice@example.com",
    name: "Alice",
    password: "password123",
  });
  assert.equal(workspace.creditBalance, 10000);

  const afterDebit = await debitWorkspaceCredits({
    workspaceId: workspace.id,
    userId: user.id,
    amount: 250,
    type: "tts_debit",
    description: "Test TTS debit",
  });
  assert.equal(afterDebit, 9750);

  const afterTopup = await creditWorkspace({
    workspaceId: workspace.id,
    userId: user.id,
    amount: 500,
    type: "topup",
    description: "Test topup",
  });
  assert.equal(afterTopup, 10250);

  await assert.rejects(
    () =>
      debitWorkspaceCredits({
        workspaceId: workspace.id,
        userId: user.id,
        amount: 99999,
        type: "tts_debit",
        description: "Overdraft attempt",
      }),
    InsufficientCreditsError
  );

  const { adminAdjustWorkspaceCredits } = await import("../credits");
  const afterAdminGrant = await adminAdjustWorkspaceCredits({
    workspaceId: workspace.id,
    adminUserId: user.id,
    delta: 5000,
    description: "Admin topup test",
  });
  assert.equal(afterAdminGrant, 15250);

  const afterAdminDebit = await adminAdjustWorkspaceCredits({
    workspaceId: workspace.id,
    adminUserId: user.id,
    delta: -1250,
    description: "Admin deduction test",
  });
  assert.equal(afterAdminDebit, 14000);
});

test("parseDirectedScript extracts chapters, timestamps, BGM cue, and voiceover tone without reading directions aloud", async () => {
  const { parseDirectedScript } = await import("../script-director");

  const sampleScript = [
    "Chapter 10 – Final Verdict: क्या 2030 तक Robots इंसानों की जगह ले लेंगे?",
    "12:40 – 13:40 | POWERFUL CONCLUSION",
    "",
    "Background Music",
    "धीरे-धीरे Emotional और Inspirational Cinematic Music शुरू करें।",
    "",
    "Voiceover – Deep, Emotional Tone",
    "",
    "तो दोस्तों...",
    "क्या 2030 तक Robots इंसानों की जगह ले लेंगे?",
    "मेरा जवाब है – पूरी तरह नहीं। [pause 1s]",
  ].join("\n");

  const parsed = parseDirectedScript(sampleScript);
  assert.equal(parsed.hasDirections, true);
  assert.equal(parsed.detectedChapters.length, 1);
  assert.equal(parsed.detectedTimestamps.length, 1);
  assert.equal(
    parsed.musicDirection,
    "धीरे-धीरे Emotional और Inspirational Cinematic Music शुरू करें।"
  );
  assert.equal(parsed.musicFadeIn, true);
  assert.equal(parsed.detectedEmotion, "deep_emotional");
  assert.equal(parsed.recommendedSpeed, 0.92);
  assert.equal(parsed.spokenText.includes("Chapter 10"), false);
  assert.equal(parsed.spokenText.includes("Background Music"), false);
  assert.equal(parsed.spokenText.includes("Voiceover"), false);
  assert.equal(parsed.spokenText.includes("तो दोस्तों..."), true);
  assert.equal(parsed.spokenText.includes("मेरा जवाब है – पूरी तरह नहीं। ..."), true);

  // Director instruction box alone should also guide tone and BGM
  const extraOnly = parseDirectedScript(
    "आज की कहानी बहुत खास है।",
    "Deep emotional storytelling tone with gradual emotional cinematic background music"
  );
  assert.equal(extraOnly.detectedEmotion, "deep_emotional");
  assert.equal(extraOnly.musicFadeIn, true);
  assert.ok(extraOnly.musicDirection);
  assert.equal(extraOnly.spokenText, "आज की कहानी बहुत खास है।");
});
