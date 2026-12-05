// GA4（Creative YOLO 公式 / creativeyolo.com）
// 本番ドメインでだけ計測する。プレビューやローカル確認の閲覧は数えない。
// ページ表示のみを送る。フォームの入力内容や個人情報は送らない。
window.GA_MEASUREMENT_ID = "G-YVG5GS4XG5";

(function () {
  var id = window.GA_MEASUREMENT_ID;
  var host = window.location.hostname;
  if (!id || id === "G-XXXXXXXXXX") return;
  if (host !== "creativeyolo.com" && host !== "www.creativeyolo.com") return;

  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
  document.head.appendChild(s);

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag("js", new Date());
  gtag("config", id);
})();
