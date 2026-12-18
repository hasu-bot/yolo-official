// コミュニティ参加応募フォーム（/community/join/）の送信先。
// サーバー側で検証してから、Supabase（community_join_applications）へ insert する。
// Vercel の yolo-official には環境変数が無いため、/model/ の応募フォーム（model/form.js）と
// 同じ公開の publishable キーを使う。秘密値ではないのでコードに書いてよい。
// 保存を許可するのは RLS の insert ポリシーのみ（select 等は不可）。詳細は
// supabase/community_join_applications.sql を参照。

const SUPABASE_URL = "https://vfvxvpuqkljtlkzncggf.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_JKqT3cV6-W-9yra5gRoBVQ_rjGv6vhm";

const MAX_LEN = { name: 100, sns: 300, about: 1000, email: 320 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 簡易レート制限。インスタンスごとのメモリ上に保持するだけなので完全ではないが、
// 連投によるスパムの抑止には十分。Fluid Compute でインスタンスが再利用される間は効く。
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_HITS = 5;
const rateHits = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const recent = (rateHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  rateHits.set(ip, recent);
  // メモリが際限なく増えないようにする（長期間起動し続けるインスタンス対策）
  if (rateHits.size > 5000) rateHits.clear();
  return recent.length > RATE_MAX_HITS;
}

function clientIp(request) {
  const forwarded = request.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length) return forwarded.split(",")[0].trim();
  return request.socket?.remoteAddress || "unknown";
}

function trimmedString(value, max) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

// 入力内容を検証する。失敗したら理由をそのまま画面に出してよい文言で返す。
function validate(body) {
  if (!body || typeof body !== "object") return "入力内容を確認してください。";

  const name = trimmedString(body.name, MAX_LEN.name);
  if (!name) return "お名前・呼び名を入力してください。";

  const sns = trimmedString(body.sns, MAX_LEN.sns);
  if (!sns) return "SNSアカウントを入力してください。";

  const about = trimmedString(body.about, MAX_LEN.about);
  if (!about) return "普段やっていること・話してみたいことを入力してください。";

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
  if (typeof body?.website === "string" && body.website.trim()) {
    return response.status(200).json({ ok: true });
  }

  const validated = validate(body);
  if (typeof validated === "string") {
    return response.status(400).json({ ok: false, message: validated });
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

    return response.status(200).json({ ok: true });
  } catch (error) {
    console.error("community-join: insert error", error);
    return response.status(502).json({ ok: false, message: "応募の保存に失敗しました。時間をおいて再度お試しください。" });
  }
}
