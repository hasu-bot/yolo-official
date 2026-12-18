-- コミュニティ参加応募フォーム（/community/join/）が書き込む先の設定。
-- 【未適用】このファイルはまだ本番に適用していない。Supabase ダッシュボードの
-- SQL Editor で内容を確認してから実行すること。
--
-- model_applications（supabase/model_applications.sql）と同じ方式：
-- Vercel の yolo-official には環境変数が無く service_role キーを置けないため、
-- /api/community-join（サーバー側）は model/form.js と同じ公開の publishable
-- キーで insert する。publishable キーは anon ロール相当なので、RLS の
-- insert ポリシーで「ハニーポット空・同意true・文字数」を強制し、select は
-- 一切許可しない（応募内容を誰にも読ませない）。

-- ── 1. テーブル本体 ────────────────────────────────────────
create table if not exists public.community_join_applications (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  name             text not null,
  sns              text not null,
  about            text not null,
  email            text not null,
  promises_agreed  boolean not null default false,
  website          text not null default '', -- ハニーポット。常に空のはず
  status           text not null default 'pending',
  reviewed_at      timestamptz,
  invite_sent_at   timestamptz,
  constraint community_join_applications_status_check
    check (status in ('pending', 'approved', 'declined')),
  -- サーバー側検証をすり抜けても、DBレベルで最低限は守る（defense in depth）
  constraint community_join_applications_name_len
    check (char_length(btrim(name)) between 1 and 100),
  constraint community_join_applications_sns_len
    check (char_length(btrim(sns)) between 1 and 300),
  constraint community_join_applications_about_len
    check (char_length(btrim(about)) between 1 and 1000),
  constraint community_join_applications_email_len
    check (char_length(btrim(email)) between 3 and 320),
  constraint community_join_applications_promises_agreed
    check (promises_agreed = true),
  constraint community_join_applications_website_empty
    check (website = '')
);

-- ── 2. RLS を有効化し、insert だけを anon に許可する ─────────
-- model_applications の "public can submit model applications" ポリシー
-- （supabase/model_applications.sql）を参考にしている。
-- クライアント側の検査は迂回できるので、要件は with check にも書く。
alter table public.community_join_applications enable row level security;

drop policy if exists "public can submit community join applications" on public.community_join_applications;

create policy "public can submit community join applications"
  on public.community_join_applications
  for insert
  to anon
  with check (
    -- ハニーポット（人間は触らない隠し項目）
    website = ''
    -- コミュニティの約束への同意
    and promises_agreed = true
    and char_length(btrim(name)) between 1 and 100
    and char_length(btrim(sns)) between 1 and 300
    and char_length(btrim(about)) between 1 and 1000
    and char_length(btrim(email)) between 3 and 320
  );

-- ── 3. 読み取りは許可しない ────────────────────────────────
-- anon に select を与えると応募内容が誰でも読める。select のポリシーを
-- 一切作らない（RLS有効時はポリシーが無ければ拒否される）。
-- 運営が見るときは Supabase ダッシュボードの Table Editor（service_role相当）を使う。

-- ── 4. 坂本蓮への通知について ─────────────────────────────
-- 【結論：今回は同じ仕組みをそのまま組み込めない。理由と、組み込む場合に
--  必要な作業を具体的に書く】
--
-- model_applications の通知は次の3点セットで動いている（調査元：
-- yolo-members/supabase/migrations/20260914-model-application-operations.sql
-- と yolo-members/app/api/model-applications/notify/route.ts）。
--   a. model_applications への insert トリガーが pg_net 経由で
--      https://yolo-members.vercel.app/api/model-applications/notify に
--      { id: new.id } を POST する（この pg_net 拡張は同じ Supabase
--      プロジェクトで既に有効）。
--   b. そのエンドポイントが yolo-members の管理用 RPC
--      （yolo_members_admin_get_model_application 等、admin_password必須）
--      で応募を1件取得し、Discord Webhook通知とメール受領通知を送る
--      （yolo-members/lib/model-application-notify.ts、lib/discord.ts、lib/email.ts）。
--   c. 送信済みフラグ（discord_notified_at / receipt_email_sent_at）を
--      同じRPC経由で更新し、二重通知を防ぐ。
-- このa〜cはすべて model_applications の列・RPC名・Discordメッセージ文面に
-- 直接結び付いており、community_join_applications 用の同じコードは
-- 存在しない。そのため「同じ仕組みをこのファイルだけに書く」ことはできない
-- （yolo-members 側に新しいRPC・新しいnotifyルート・新しいDiscordメッセージ
-- 組み立てが必要で、それは別リポジトリへの変更になる）。
--
-- なお、2026-10-06 に yolo-members へ追加された新しい通知基盤（outbox方式、
-- 20261006-hub-notification-*.sql）は本稿時点でもまだ「未適用」のドラフトで、
-- model_applications を含め本番では稼働していない。したがって今から新規に
-- 作るなら、使い捨てのpg_net直叩きより将来こちらに乗せる前提で設計した方が
-- 手戻りが少ない。
--
-- 【将来、同じ仕組みを使う場合の具体的な作業（yolo-members 側・未実施）】
--   1. yolo-members/supabase/migrations/ に新しいマイグレーションを追加し、
--      community_join_applications 用の管理RPC
--      （yolo_members_admin_list_community_join_applications 等、
--      20260914-model-application-operations.sql と同じ admin_password
--      ガード付き）を作る。
--   2. yolo-members に app/api/community-join-applications/notify/route.ts と
--      lib/community-join-application-notify.ts を新規作成し、
--      lib/discord.ts に notifyDiscordCommunityJoinApplication 相当を足す
--      （model-application-notify.ts が実装の型）。
--   3. このテーブルに updated_at / discord_notified_at 列を足し、
--      insert トリガーから 2. のURLへ pg_net.http_post する
--      （20260914-model-application-operations.sql の
--      private.enqueue_model_application_notification() が実装の型）。
--   4. 上記はすべて yolo-members のPRとして別途レビュー・適用する
--      （このリポジトリ単独では完結しない）。
--
-- 【それまでの暫定運用（今すぐ使える・追加実装なし）】
--   蓮さんが Supabase ダッシュボードの Table Editor で
--   community_join_applications を status = 'pending' で定期的に見る。
--   承認したら status を 'approved' に更新し、招待リンクを送ったら
--   invite_sent_at を now() に更新する。
--
-- ── 現状確認用クエリ（ダッシュボードのSQL Editorで） ─────────
-- select id, created_at, name, sns, email
--   from public.community_join_applications
--  where status = 'pending'
--  order by created_at asc;
