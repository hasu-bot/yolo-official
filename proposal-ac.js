/* 案A×C CINEMATIC × PLATFORM — ヒーローの写真クロスフェード（reduced-motion では停止）。
   メニュー開閉・LINEリンク解決は site.js が担当。 */
(function () {
  var newsBand = document.querySelector(".pa-news-band");
  var newsItems = document.querySelectorAll("#news .pa-news-list > li");
  if (newsBand && newsItems.length) {
    var bandList = newsBand.querySelector(".pa-news-band-list");
    Array.from(newsItems).slice(0, 3).forEach(function (item) {
      bandList.appendChild(item.cloneNode(true));
    });
    newsBand.hidden = false;
  }

  var slides = document.querySelectorAll("[data-hero-slides] .pa-slide");
  var motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduce = motion.matches;
  if (slides.length > 1 && !reduce) {
    var i = 0;
    setInterval(function () {
      if (document.hidden || motion.matches) return;
      slides[i].classList.remove("is-active");
      i = (i + 1) % slides.length;
      slides[i].classList.add("is-active");
    }, 6500);
  }

  /* スクロール出現：位置ずらしのみ（opacity は触らないので、JSなし・全画面撮影でも内容は見える） */
  var targets = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("pa-in"); io.unobserve(e.target); }
      });
    }, { threshold: 0.1 });
    targets.forEach(function (el) { el.classList.add("pa-arm"); io.observe(el); });
  }

  // 出現する瞬間だけアニメーションを付け、画面外の本文も撮影できる状態にする。
  if ("IntersectionObserver" in window && !reduce) {
    var yoloObserver = new IntersectionObserver(function (entries, observer) {
      entries.forEach(function (entry) {
        if (entry.intersectionRatio < 0.2) return;
        entry.target.classList.add("ac-yolo-in");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.2 });
    document.documentElement.classList.add("ac-yolo-motion");
    document.querySelectorAll("[data-yolo-reveal]").forEach(function (block) {
      yoloObserver.observe(block);
    });
  }

  /* フィルムストリップ：デスクトップではゆっくり流れる。触れる・フォーカスで停止。スクロール／スワイプは常に可能 */
  var strip = document.querySelector(".pa-strip");
  if (strip && !reduce && window.matchMedia("(hover: hover)").matches) {
    var dir = 1, paused = false, pos = 0;
    ["mouseenter", "focusin", "touchstart", "wheel", "pointerdown"].forEach(function (ev) { strip.addEventListener(ev, function () { paused = true; }, { passive: true }); });
    strip.addEventListener("mouseleave", function () { paused = false; pos = strip.scrollLeft; });
    var tick = function () {
      if (!paused && !document.hidden && !motion.matches) {
        var max = strip.scrollWidth - strip.clientWidth;
        pos += dir * 0.5;
        if (pos >= max) { pos = max; dir = -1; } else if (pos <= 0) { pos = 0; dir = 1; }
        strip.scrollLeft = pos;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  var header = document.querySelector("[data-header]");
  if (header) {
    var onScroll = function () { header.classList.toggle("is-solid", window.scrollY > 40); };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }
})();

const years = document.querySelector('.timeline-years');
const controls = document.querySelector('.timeline-controls');
const [previousYear, nextYear] = controls.querySelectorAll('button');

function updateTimelineControls() {
  const limit = years.scrollWidth - years.clientWidth;
  controls.hidden = limit <= 1;
  previousYear.disabled = years.scrollLeft <= 1;
  nextYear.disabled = years.scrollLeft >= limit - 1;
}

controls.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;

  const limit = years.scrollWidth - years.clientWidth;
  const stops = [...years.children].map(year => year.offsetLeft - years.firstElementChild.offsetLeft);
  const next = button === nextYear
    ? Math.min(limit, stops.find(offset => offset > years.scrollLeft + 1) ?? limit)
    : stops.findLast(offset => offset < years.scrollLeft - 1) ?? 0;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  years.scrollTo({ left: next, behavior: reduce ? 'instant' : 'smooth' });
});

years.addEventListener('scroll', updateTimelineControls, { passive: true });
new ResizeObserver(updateTimelineControls).observe(years);
updateTimelineControls();

let drag;
years.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, left: years.scrollLeft };
  years.setPointerCapture(event.pointerId);
});
years.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const distance = drag.x - event.clientX;
  if (Math.abs(distance) > 4) years.classList.add('is-dragging');
  if (years.classList.contains('is-dragging')) years.scrollLeft = drag.left + distance;
});
years.addEventListener('lostpointercapture', () => {
  drag = undefined;
  years.classList.remove('is-dragging');
});
