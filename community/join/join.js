/* /community/join/ コミュニティ参加応募フォームの送信処理。
   実際の保存とサーバー側検証は /api/community-join が行う。
   ここではクライアント側の入力チェックと、送信中・成功・失敗の表示だけを受け持つ。 */
(function () {
  var form = document.getElementById('community-join-form');
  if (!form) return;

  var submitButton = document.getElementById('cmj-submit');
  var statusEl = document.getElementById('cmj-status');

  function setStatus(message, state) {
    statusEl.textContent = message || '';
    if (state) statusEl.dataset.state = state;
    else delete statusEl.dataset.state;
  }

  function showSuccess() {
    var main = document.querySelector('.cmj-form-sec .cmj-narrow');
    if (!main) return;
    main.innerHTML =
      '<div class="cmj-success">' +
      '<h2>応募を受け付けました。</h2>' +
      '<p>内容を確認のうえ、合う方にはメールなどでDiscordの招待リンクをお送りします。<br />確認には数日かかる場合があります。</p>' +
      '</div>' +
      '<p class="cmj-back"><a class="cm-text-link" href="/community/">← コミュニティ紹介ページへ戻る</a></p>';
    main.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    setStatus('', '');

    var data = new FormData(form);

    // ハニーポット：人間には見えない欄が埋まっていたら、送信せずに成功扱いにする
    if (String(data.get('website') || '').trim()) {
      setStatus('応募を受け付けました。', 'success');
      form.reset();
      return;
    }

    if (!form.reportValidity()) return;

    var payload = {
      name: String(data.get('name') || '').trim(),
      sns: String(data.get('sns') || '').trim(),
      about: String(data.get('about') || '').trim(),
      email: String(data.get('email') || '').trim(),
      promisesAgreed: data.get('promises_agreed') === 'on',
      website: ''
    };

    submitButton.disabled = true;
    submitButton.textContent = '送信中…';
    setStatus('送信しています…');

    try {
      var response = await fetch('/api/community-join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      var result = null;
      try { result = await response.json(); } catch (e) { result = null; }

      if (!response.ok || !result || !result.ok) {
        throw new Error((result && result.message) || '送信できませんでした。');
      }

      showSuccess();
    } catch (error) {
      console.error('Community join submit failed:', error);
      setStatus(
        (error && error.message) || '送信できませんでした。通信状況をご確認のうえ、もう一度お試しください。',
        'error'
      );
      submitButton.disabled = false;
      submitButton.textContent = '応募を送信する';
    }
  });
})();
