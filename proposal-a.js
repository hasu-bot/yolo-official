/* 案A CINEMATIC — ヒーローの写真クロスフェード（reduced-motion では停止）。
   メニュー開閉・LINEリンク解決は site.js が担当。 */
(function () {
  var slides = document.querySelectorAll("[data-hero-slides] .pa-slide");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (slides.length > 1 && !reduce) {
    var i = 0;
    setInterval(function () {
      if (document.hidden) return;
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

  /* フィルムストリップ：デスクトップではゆっくり流れる。触れる・フォーカスで停止。スクロール／スワイプは常に可能 */
  var strip = document.querySelector(".pa-strip");
  if (strip && !reduce && window.matchMedia("(hover: hover)").matches) {
    var dir = 1, paused = false, pos = 0;
    ["mouseenter", "focusin", "touchstart", "wheel", "pointerdown"].forEach(function (ev) { strip.addEventListener(ev, function () { paused = true; }, { passive: true }); });
    strip.addEventListener("mouseleave", function () { paused = false; pos = strip.scrollLeft; });
    var tick = function () {
      if (!paused && !document.hidden) {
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
