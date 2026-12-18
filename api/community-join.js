// コミュニティ参加応募フォーム（/community/join/）の送信先。
// サーバー側で Origin / レート制限 / 重複送信 / 入力内容を検証してから、
// Supabase（community_join_applications）へ insert する。
// Vercel の yolo-official には環境変数が無いため、/model/ の応募フォーム（model/form.js）と
// 同じ公開の publishable キーを使う。秘密値ではないのでコードに書いてよい。
// 保存を許可するのは RLS の insert ポリシーのみ（select 等は不可）。詳細は
// supabase/community_join_applications.sql を参照。

const SUPABASE_URL = "https://vfvxvpuqkljtlkzncggf.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_JKqT3cV6-W-9yra5gRoBVQ_rjGv6vhm";

const MAX_LEN = { name: 100, sns: 300, about: 1000, email: 320 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_TOPICS = new Set([
  "AI・生成ツール",
  "写真・カメラ",
  "映像・映画",
  "演技・モデル",
  "デザイン・制作",
  "音楽",
  "これから始める"
]);

// 簡易レート制限。インスタンスごとのメモリ上に保持するだけなので完全ではないが、
// 連投によるスパムの抑止には十分。Fluid Compute でインスタンスが再利用される間は効く。
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_HITS = 5;
const rateHits = new Map();

// 同一メールアドレスによる短時間の重複送信防止（30分クールダウン）
const DUPLICATE_WINDOW_MS = 30 * 60 * 1000;
const recentEmails = new Map();

function isAllowedOrigin(value) {
  if (typeof value !== "string" || !value.trim()) return true;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === "creativeyolo.com" || host === "www.creativeyolo.com") {
    return parsed.protocol === "https:";
  }
  if (host.endsWith(".vercel.app")) {
    return parsed.protocol === "https:";
  }
  if (host === "localhost" || host === "127.0.0.1") {
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  }
  return false;
}

function isOriginAllowed(request) {
  const headers = request.headers || {};
  const secFetchSite = headers["sec-fetch-site"];
  if (typeof secFetchSite === "string" && secFetchSite.toLowerCase() === "cross-site") {
    return false;
  }
  const origin = headers.origin;
  if (typeof origin === "string" && origin.trim()) {
    return isAllowedOrigin(origin);
  }
  const referer = headers.referer;
  if (typeof referer === "string" && referer.trim()) {
    return isAllowedOrigin(referer);
  }
  return true;
}

function isRateLimited(ip) {
  const now = Date.now();
  const recent = (rateHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  rateHits.set(ip, recent);
  // メモリが際限なく増えないようにする（長期間起動し続けるインスタンス対策）
  if (rateHits.size > 5000) rateHits.clear();
  return recent.length > RATE_MAX_HITS;
}

function isDuplicateEmail(email) {
  const now = Date.now();
  const key = email.toLowerCase();
  const prev = recentEmails.get(key);
  if (prev && now - prev < DUPLICATE_WINDOW_MS) {
    return true;
  }
  if (prev) recentEmails.delete(key);
  return false;
}

function markEmailSubmitted(email) {
  const now = Date.now();
  if (recentEmails.size > 5000) {
    for (const [k, t] of recentEmails.entries()) {
      if (now - t >= DUPLICATE_WINDOW_MS) recentEmails.delete(k);
    }
    if (recentEmails.size > 5000) recentEmails.clear();
  }
  recentEmails.set(email.toLowerCase(), now);
}

function clientIp(request) {
  const headers = request.headers || {};
  const vercelForwarded = headers["x-vercel-forwarded-for"];
  if (typeof vercelForwarded === "string" && vercelForwarded.length) {
    return vercelForwarded.split(",")[0].trim();
  }
  const forwarded = headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.length) {
    return realIp.trim();
  }
  return request.socket?.remoteAddress || "unknown";
}

function trimmedString(value, max) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function sanitizeTopics(topics) {
  if (!Array.isArray(topics)) return [];
  const unique = [];
  for (const item of topics) {
    if (typeof item !== "string") continue;
    const t = item.trim();
    if (ALLOWED_TOPICS.has(t) && !unique.includes(t)) {
      unique.push(t);
    }
  }
  return unique;
}

// 入力内容を検証する。失敗したら理由をそのまま画面に出してよい文言で返す。
function validate(body) {
  if (!body || typeof body !== "object") return "入力内容を確認してください。";

  const name = trimmedString(body.name, MAX_LEN.name);
  if (!name) return "お名前・呼び名を入力してください。";

  const sns = trimmedString(body.sns, MAX_LEN.sns);
  if (!sns) return "SNSアカウントを入力してください。";

  const rawAbout = trimmedString(body.about, MAX_LEN.about);
  if (!rawAbout) return "普段やっていること・話してみたいことを入力してください。";

  const topics = sanitizeTopics(body.topics);
  let about = rawAbout;
  if (topics.length) {
    const prefix = `【興味】${topics.join(" / ")}\n`;
    if (prefix.length + rawAbout.length <= MAX_LEN.about) {
      about = `${prefix}${rawAbout}`;
    } else {
      const remaining = MAX_LEN.about - prefix.length;
      about = `${prefix}${rawAbout.slice(0, Math.max(0, remaining))}`.trim();
    }
  }

  const email = trimmedString(body.email, MAX_LEN.email);
  if (!email || !EMAIL_RE.test(email)) return "メールアドレスの形式を確認してください。";

  if (body.promisesAgreed !== true) return "コミュニティの約束への同意にチェックをお願いします。";

  return { name, sns, about, email, promisesAgreed: true };
}

export default async function handler(request, response) {
  for (const name of ["Cache-Control", "CDN-Cache-Control", "Vercel-CDN-Cache-Control"]) {
    response.setHeader(name, "no-store");
  }
  response.setHeader("X-Content-Type-Options", "nosniff");

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ ok: false, message: "Method not allowed" });
  }

  if (!isOriginAllowed(request)) {
    return response.status(403).json({ ok: false, message: "不正な送信元からのリクエストです。公式サイトの応募フォームから送信してください。" });
  }

  if (isRateLimited(clientIp(request))) {
    return response.status(429).json({ ok: false, message: "送信が集中しています。しばらく時間をおいてもう一度お試しください。" });
  }

  let body = request.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return response.status(400).json({ ok: false, message: "入力内容を確認してください。" });
    }
  }

  // ハニーポット：画面外の隠し項目が埋まっていたら、保存せずに成功扱いで返す
  // 新隠し欄（hpCheck）と旧隠し欄（website）の両方をチェックする
  const hpFilled =
    (typeof body?.hpCheck === "string" && body.hpCheck.trim()) ||
    (typeof body?.website === "string" && body.website.trim());
  if (hpFilled) {
    return response.status(200).json({ ok: true });
  }

  const validated = validate(body);
  if (typeof validated === "string") {
    return response.status(400).json({ ok: false, message: validated });
  }

  if (isDuplicateEmail(validated.email)) {
    return response.status(409).json({
      ok: false,
      message: "このメールアドレスからの応募はすでに受け付けています。入力内容を修正したい場合は creative.yolo0406@gmail.com までご連絡ください。"
    });
  }

  try {
    const insertResponse = await fetch(`${SUPABASE_URL}/rest/v1/community_join_applications`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        name: validated.name,
        sns: validated.sns,
        about: validated.about,
        email: validated.email,
        promises_agreed: true,
        website: ""
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!insertResponse.ok) {
      const detail = await insertResponse.text().catch(() => "");
      console.error("community-join: insert failed", insertResponse.status, detail);
      return response.status(502).json({ ok: false, message: "応募の保存に失敗しました。時間をおいて再度お試しください。" });
    }

    markEmailSubmitted(validated.email);
    return response.status(200).json({ ok: true });
  } catch (error) {
    console.error("community-join: insert error", error);
    return response.status(502).json({ ok: false, message: "応募の保存に失敗しました。時間をおいて再度お試しください。" });
  }
}
