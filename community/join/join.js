/* /community/join/ コミュニティ参加応募フォームの送信処理。
   実際の保存とサーバー側検証は /api/community-join が行う。
   ここではクライアント側の入力チェック・インラインエラー表示・送信状態の管理を受け持つ。 */
(function () {
  var form = document.getElementById('community-join-form');
  if (!form) return;

  var CONTACT_EMAIL = 'creative.yolo0406@gmail.com';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var submitButton = document.getElementById('cmj-submit');
  var statusEl = document.getElementById('cmj-status');
  var introSection = document.getElementById('cmj-intro');

  var fields = {
    name: {
      input: document.getElementById('cmj-name'),
      error: document.getElementById('cmj-name-error'),
      wrap: form.querySelector('[data-field="name"]')
    },
    sns: {
      input: document.getElementById('cmj-sns'),
      error: document.getElementById('cmj-sns-error'),
      wrap: form.querySelector('[data-field="sns"]')
    },
    about: {
      input: document.getElementById('cmj-about'),
      error: document.getElementById('cmj-about-error'),
      wrap: form.querySelector('[data-field="about"]')
    },
    email: {
      input: document.getElementById('cmj-email'),
      error: document.getElementById('cmj-email-error'),
      wrap: form.querySelector('[data-field="email"]')
    },
    promises: {
      input: document.getElementById('cmj-promises-agreed'),
      error: document.getElementById('cmj-promises-error'),
      wrap: form.querySelector('[data-field="promises"]')
    }
  };

  function setStatus(message, state, withContactLink) {
    statusEl.textContent = '';
    if (message) {
      statusEl.appendChild(document.createTextNode(message));
    }
    if (withContactLink) {
      statusEl.appendChild(document.createElement('br'));
      statusEl.appendChild(document.createTextNode('解決しない場合は '));
      var mail = document.createElement('a');
      mail.href = 'mailto:' + CONTACT_EMAIL;
      mail.className = 'cm-text-link';
      mail.textContent = CONTACT_EMAIL;
      statusEl.appendChild(mail);
      statusEl.appendChild(document.createTextNode(' までご連絡ください。'));
    }
    if (state) statusEl.dataset.state = state;
    else delete statusEl.dataset.state;
  }

  function setFieldError(key, message) {
    var field = fields[key];
    if (!field) return;
    if (message) {
      field.wrap.classList.add('is-invalid');
      field.input.setAttribute('aria-invalid', 'true');
      field.error.textContent = message;
      field.error.hidden = false;
    } else {
      field.wrap.classList.remove('is-invalid');
      field.input.removeAttribute('aria-invalid');
      field.error.textContent = '';
      field.error.hidden = true;
    }
  }

  function clearAllErrors() {
    Object.keys(fields).forEach(function (key) { setFieldError(key, ''); });
  }

  Object.keys(fields).forEach(function (key) {
    var input = fields[key].input;
    if (!input) return;
    var eventName = input.type === 'checkbox' ? 'change' : 'input';
    input.addEventListener(eventName, function () {
      setFieldError(key, '');
    });
  });

  function validateForm(values) {
    clearAllErrors();
    var firstInvalidKey = null;

    function fail(key, message) {
      setFieldError(key, message);
      if (!firstInvalidKey) firstInvalidKey = key;
    }

    if (!values.name) {
      fail('name', 'お名前・呼び名を入力してください（ニックネームでも大丈夫です）。');
    } else if (values.name.length > 100) {
      fail('name', 'お名前・呼び名は100文字以内で入力してください。');
    }

    if (!values.sns) {
      fail('sns', 'SNSアカウントまたはポートフォリオ等のURLを入力してください。');
    } else if (values.sns.length > 300) {
      fail('sns', 'SNSアカウントは300文字以内で入力してください。');
    }

    if (!values.about) {
      fail('about', '普段やっていること・話してみたいことを入力してください（ひとことでも大丈夫です）。');
    } else if (values.about.length > 900) {
      fail('about', '内容は900文字以内で入力してください。');
    }

    if (!values.email) {
      fail('email', 'メールアドレスを入力してください。');
    } else if (values.email.length > 320 || !EMAIL_RE.test(values.email)) {
      fail('email', 'メールアドレスの形式を確認してください（例：name@example.com）。');
    }

    if (!values.promisesAgreed) {
      fail('promises', 'コミュニティの約束をご確認のうえ、チェックを入れてください。');
    }

    if (firstInvalidKey) {
      var target = fields[firstInvalidKey];
      target.wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.input.focus({ preventScroll: true });
      setStatus('未入力または形式に誤りのある項目があります。赤枠の箇所をご確認ください。', 'error', false);
      return false;
    }

    return true;
  }

  function showSuccess(submittedEmail) {
    var main = document.querySelector('.cmj-form-sec .cmj-narrow');
    if (!main) return;
    if (introSection) introSection.hidden = true;

    var box = document.createElement('div');
    box.className = 'cmj-success';

    var heading = document.createElement('h2');
    heading.textContent = '応募を受け付けました。';
    box.appendChild(heading);

    var p1 = document.createElement('p');
    p1.textContent = 'ご応募ありがとうございます。代表の坂本蓮が内容を確認のうえ、参加をお願いしたい方へ2〜3日以内にDiscordの招待リンクをお送りします。';
    box.appendChild(p1);

    if (submittedEmail) {
      var emailBox = document.createElement('p');
      emailBox.className = 'cmj-success-email';
      emailBox.appendChild(document.createTextNode('ご案内先のメールアドレス'));
      var strong = document.createElement('strong');
      strong.textContent = submittedEmail;
      emailBox.appendChild(strong);
      box.appendChild(emailBox);
    }

    var p2 = document.createElement('p');
    p2.className = 'cmj-success-note';
    p2.appendChild(document.createTextNode('※ 自動返信メールはお送りしていません。見送りの場合のご連絡も行っていませんので、あらかじめご了承ください。'));
    p2.appendChild(document.createElement('br'));
    p2.appendChild(document.createTextNode('※ メールアドレスに誤りがある場合や、応募の取り消しをご希望の場合は '));
    var mail = document.createElement('a');
    mail.href = 'mailto:' + CONTACT_EMAIL;
    mail.className = 'cm-text-link';
    mail.textContent = CONTACT_EMAIL;
    p2.appendChild(mail);
    p2.appendChild(document.createTextNode(' までご連絡ください。'));
    box.appendChild(p2);

    var back = document.createElement('p');
    back.className = 'cmj-back';
    var backLink = document.createElement('a');
    backLink.className = 'cm-text-link';
    backLink.href = '/community/';
    backLink.textContent = '← コミュニティ紹介ページへ戻る';
    back.appendChild(backLink);

    main.textContent = '';
    main.appendChild(box);
    main.appendChild(back);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    setStatus('', '', false);

    var data = new FormData(form);
    var values = {
      name: String(data.get('name') || '').trim(),
      sns: String(data.get('sns') || '').trim(),
      about: String(data.get('about') || '').trim(),
      email: String(data.get('email') || '').trim(),
      topics: data.getAll('topics').map(function (v) { return String(v).trim(); }).filter(Boolean),
      promisesAgreed: data.get('promises_agreed') === 'on',
      hpCheck: String(data.get('hp_check_field') || '').trim()
    };

    if (!validateForm(values)) return;

    // ハニーポット：人間には見えない隠し欄が埋まっていたら、保存せず通常と同じ完了画面を出す
    if (values.hpCheck) {
      showSuccess(values.email);
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = '送信中…';
    setStatus('送信しています…', '', false);

    try {
      var response = await fetch('/api/community-join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.name,
          sns: values.sns,
          about: values.about,
          topics: values.topics,
          email: values.email,
          promisesAgreed: values.promisesAgreed,
          hpCheck: ''
        })
      });

      var result = null;
      try { result = await response.json(); } catch (e) { result = null; }

      if (!response.ok || !result || !result.ok) {
        throw new Error((result && result.message) || '送信できませんでした。');
      }

      showSuccess(values.email);
    } catch (error) {
      console.error('Community join submit failed:', error);
      setStatus(
        (error && error.message) || '送信できませんでした。通信状況をご確認のうえ、もう一度お試しください。',
        'error',
        true
      );
      submitButton.disabled = false;
      submitButton.textContent = '応募を送信する';
    }
  });
})();
