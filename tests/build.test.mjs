import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSite } from '../scripts/build.mjs';
import { startPreview } from '../scripts/preview.mjs';

test('deployment build preserves existing pages and excludes source, samples and stale profiles', async t => {
  const output = await mkdtemp(path.join(tmpdir(), 'yolo-public-build-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await mkdir(path.join(output, 'talents/withdrawn'), { recursive: true });
  await writeFile(path.join(output, 'talents/withdrawn/index.html'), 'stale');
  const { count } = await buildSite({ output });
  assert.equal(count, 0);
  const files = await readdir(output);
  for (const name of ['content', 'scripts', 'tests', 'docs', '.git', '.claude', 'supabase', 'package.json']) assert.ok(!files.includes(name), name);
  assert.ok(!files.includes('talents'), 'public profiles must use the live HUB gateway');
  const { server, url } = await startPreview({ root: output, port: 0 });
  t.after(() => new Promise(resolve => server.close(resolve)));
  for (const route of ['/', '/model/', '/history/', '/community/', '/community/join/', '/games/', '/games/mayonaka-kippu/', '/games/lumina/', '/privacy/', '/community/community.css', '/community/join/join.css', '/community/join/join.js', '/casting/', '/talents.css', '/model-chrome.css', '/proposal-ac.js', '/talents.js', '/model/form.js']) assert.equal((await fetch(url + route)).status, 200, route);
  for (const route of ['/content/talents.json', '/scripts/talents.mjs', '/talents/sample-a/', '/talents/withdrawn/']) assert.equal((await fetch(url + route)).status, 404, route);
});

test('every local stylesheet, script and image referenced by built pages is shipped', async t => {
  const output = await mkdtemp(path.join(tmpdir(), 'yolo-public-refs-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await buildSite({ output });
  const pages = (await readdir(output, { recursive: true })).filter(file => file.endsWith('.html'));
  assert.ok(pages.length >= 4);
  const missing = [];
  for (const page of pages) {
    const html = await readFile(path.join(output, page), 'utf8');
    for (const [, ref] of html.matchAll(/(?:href|src)="(\/[^"#?]*\.(?:css|js|png|jpe?g|webp|svg|ico|txt|xml))(?:[?#][^"]*)?"/g)) {
      try { await readFile(path.join(output, ref)); } catch { missing.push(`${page} → ${ref}`); }
    }
  }
  assert.deepEqual(missing, []);
  for (const file of ['robots.txt', 'sitemap.xml', 'public-navigation.css']) assert.ok((await readFile(path.join(output, file))).length > 0, file);
  const sitemap = await readFile(path.join(output, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/creativeyolo\.com\/talents\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/creativeyolo\.com\/history\/<\/loc>/);
  assert.equal(sitemap.split('<loc>https://creativeyolo.com/community/</loc>').length - 1, 1);
  assert.equal(sitemap.split('<loc>https://creativeyolo.com/casting/</loc>').length - 1, 1);
});

test('homepage publishes Organization JSON-LD and only confirmed production domains', async t => {
  const output = await mkdtemp(path.join(tmpdir(), 'yolo-public-seo-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await buildSite({ output });
  const pages = (await readdir(output, { recursive: true })).filter(file => file.endsWith('.html'));
  const htmlByPage = new Map();
  for (const page of pages) htmlByPage.set(page, await readFile(path.join(output, page), 'utf8'));
  for (const [page, html] of htmlByPage) {
    assert.doesNotMatch(html, /yolo-film-festival\.vercel\.app|yolo-magazine\.rencame\.net/, page);
    assert.doesNotMatch(html, /last-call-movie\.vercel\.app|yolo-soudan\.vercel\.app/i, page);
    assert.doesNotMatch(html, /href="\/hub\/|letter-camera-consultation\.vercel\.app|lumina-site-ecru\.vercel\.app/i, page);
  }
  const top = htmlByPage.get('index.html');
  assert.match(top, /href="https:\/\/festival\.creativeyolo\.com\/"/);
  assert.match(top, /href="https:\/\/magazine\.creativeyolo\.com\/"/);
  for (const host of ['letter.creativeyolo.com', 'lastcall.creativeyolo.com', 'soudan.creativeyolo.com']) {
    assert.match(top, new RegExp(`https://${host.replaceAll('.', '\\.')}/`));
  }
  for (const dest of ['community.creativeyolo.com/my', 'community.creativeyolo.com/events', 'annual.creativeyolo.com/', 'annual.creativeyolo.com/2026/']) {
    assert.ok(top.includes(`href="https://${dest}"`), dest);
  }
  const blocks = [...top.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));
  assert.equal(blocks.length, 1);
  const graph = blocks[0];
  assert.equal(graph['@context'], 'https://schema.org');
  const org = graph['@graph'].find(node => node['@type'] === 'Organization');
  assert.equal(org['@id'], 'https://creativeyolo.com/#organization');
  assert.equal(org.name, 'Creative YOLO');
  assert.equal(org.url, 'https://creativeyolo.com/');
  assert.equal(org.logo, 'https://creativeyolo.com/assets/ogp.png');
  assert.equal(org.founder['@id'], 'https://ren-sakamoto.com/#person');
  const site = graph['@graph'].find(node => node['@type'] === 'WebSite');
  assert.equal(site['@id'], 'https://creativeyolo.com/#website');
  assert.equal(site.publisher['@id'], org['@id']);
  assert.deepEqual(org.sameAs, [
    'https://festival.creativeyolo.com/',
    'https://magazine.creativeyolo.com/',
    'https://community.creativeyolo.com/',
    'https://x.com/creative_YOLO',
    'https://www.instagram.com/creative.yolo/',
    'https://line.me/R/ti/p/@140irxqh',
  ]);
  for (const value of org.sameAs) assert.match(value, /^https:\/\/[^ ]+$/);
});

test('top page shows listed models with a link to all models, and keeps the original visual when none are listed', async t => {
  const { withFeaturedTalents } = await import('../scripts/build.mjs');
  const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(withFeaturedTalents(source, []), source);
  const output = await mkdtemp(path.join(tmpdir(), 'yolo-public-top-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await buildSite({ output });
  const top = await readFile(path.join(output, 'index.html'), 'utf8');
  assert.match(top, /<a href="\/talents\/yuka\/"><img src="\/assets\/talents\/yuka\.webp"/);
  assert.match(top, /<a class="talent-featured-all" href="\/talents\/">/);
  assert.doesNotMatch(top, /MODEL<br \/>ACTOR/);
});

test('/community/ is published without placeholders, unconfirmed labels or repeated photos', async t => {
  const output = await mkdtemp(path.join(tmpdir(), 'yolo-public-community-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await buildSite({ output });
  const html = await readFile(path.join(output, 'community/index.html'), 'utf8');
  assert.match(html, /<link rel="canonical" href="https:\/\/creativeyolo\.com\/community\/" \/>/);
  assert.doesNotMatch(html, /確認中|ラストコール|RANGERS|href="#"/);
  assert.doesNotMatch(html, /100人以上|14件/);
  assert.equal([...html.replace(/<[^>]+>/g, '').matchAll(/約100名/g)].length, 1, '約100名 must appear exactly once');
  assert.ok(!html.includes('id="people"'));
  assert.equal([...html.matchAll(/data-line/g)].length, 2);
  assert.equal([...html.matchAll(/cm-btn-primary/g)].length, 1);
  const photos = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(photos).size, photos.length, 'the same photo must not appear twice');
  const top = await readFile(path.join(output, 'index.html'), 'utf8');
  assert.match(top, /href="\/community\/">コミュニティのくわしい紹介を見る →/);
});

test('site review fixes: lumina is past, festival copy is current, acting practice is past, join step 3 matches, /community/ title targets Kumamoto creators', async t => {
  const output = await mkdtemp(path.join(tmpdir(), 'yolo-public-review-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await buildSite({ output });
  const top = await readFile(path.join(output, 'index.html'), 'utf8');
  const history = await readFile(path.join(output, 'history/index.html'), 'utf8');
  const community = await readFile(path.join(output, 'community/index.html'), 'utf8');

  const next = history.match(/<ul class="next-list">([\s\S]*?)<\/ul>/)?.[1] ?? '';
  assert.doesNotMatch(next, /lumina|第2回「あなたのまちの映画祭」/);
  const y2026 = history.match(/<section class="history-year" id="y2026"[\s\S]*?<\/section>/)[0];
  assert.match(y2026, /第3回 写真映像展「lumina/);
  assert.ok(y2026.includes('href="https://annual.creativeyolo.com/2026/"'));
  assert.doesNotMatch(y2026, /\d+ ACTIVIT/, '2026 count is still being confirmed');
  assert.doesNotMatch(top, /<h3>2026<\/h3><span>\d+ ACTIVIT/, '2026 count is still being confirmed');

  for (const html of [top, history]) {
    assert.doesNotMatch(html, /全国から作品を募集しています/);
    const festival = html === top ? top.match(/<section class="pa-next"[\s\S]*?<\/section>/)[0] : y2026;
    assert.match(festival, /datetime="2026-12-12"/);
    assert.match(festival, /短編映画7作品を上映しました/);
    assert.ok(festival.includes('href="https://festival.creativeyolo.com/awards.html"'));
    assert.ok(festival.includes('href="https://festival.creativeyolo.com/awards.html#report"'));
    assert.doesNotMatch(festival, /来場予約|Next \/ Upcoming/);
  }

  const projects = top.match(/<ol class="pa-project-list"[\s\S]*?<\/ol>/)[0];
  assert.doesNotMatch(projects, /演技練習会|MONTHLY/);
  assert.equal([...projects.matchAll(/<li[ >]/g)].length, 5);
  assert.deepEqual([...projects.matchAll(/<span aria-hidden="true">(\d+)<\/span>/g)].map(m => m[1]), ['01', '02', '03', '04', '05']);
  assert.match(projects, /ラストコール/);
  assert.match(history, /<h3>演技練習会<\/h3>/);
  assert.doesNotMatch(history, /続けられる場所をつくっています/);
  const kinds = history.match(/<p class="kinds">[^<]*<\/p>/)[0];
  assert.equal(kinds, '<p class="kinds">フォトウォーク、撮影会、ワークショップ、作品制作、展示、映画祭。</p>');

  const step3 = '気になる撮影会や企画があれば参加してみる';
  for (const html of [top, history, community]) {
    assert.ok(html.includes(step3));
    assert.doesNotMatch(html, /撮影会・練習会・企画/);
  }

  const title = community.match(/<title>([^<]+)<\/title>/)[1];
  assert.match(title, /熊本/);
  assert.match(title, /クリエイター/);
  assert.match(title, /Creative YOLO/);
});

test('/games/ is linked from the top page and only links games that have a live site', async t => {
  const output = await mkdtemp(path.join(tmpdir(), 'yolo-public-games-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await buildSite({ output });
  const html = await readFile(path.join(output, 'games/index.html'), 'utf8');
  const top = await readFile(path.join(output, 'index.html'), 'utf8');
  assert.match(top, /<section class="gm-home" id="games"[\s\S]*?href="\/games\/"/);
  assert.doesNotMatch(html, /href="#"/);
  const cards = [...html.matchAll(/<li>\s*<(a|div) class="gm-card"([^>]*)>([\s\S]*?)<\/li>/g)];
  assert.ok(cards.length >= 1);
  for (const [, tag, attrs, body] of cards) {
    if (tag === 'a') assert.match(attrs, /href="(?:https:\/\/|\/games\/[a-z-]+\/")/);
    else assert.match(body, /準備中/);
  }
});
