/* KiMiC ISSUE TODAY — 트랙 필터 · 뉴스레터 구독(밴드 + 모달) · 헤더 그림자
   트랙을 추가하는 법:
     1) 카드에 data-track="새트랙" (data-status="live" 또는 "soon")을 붙입니다.
     2) 필터 바에 <button class="filter-tab" data-filter="새트랙"> 버튼을 하나 더 둡니다.
     3) newsroom.js 의 TRACK_LABEL 에 '새트랙': '표시 이름' 을 한 줄 추가합니다.
   카드 수와 탭 옆 숫자, 결과 문구는 자동으로 다시 계산됩니다.

   뉴스레터 구독:
     - 구글 Apps Script 웹 앱(시트: KIMIC_뉴스레터_구독자)으로 JSON을 보냅니다.
     - Content-Type 을 text/plain 으로 보내 CORS 사전 요청(preflight) 없이 전달하고,
       Apps Script 의 302 리다이렉트를 따라가 최종 JSON 을 읽습니다.
     - 새 배포를 만들면 아래 SUBSCRIBE_ENDPOINT 값만 바꾸면 됩니다. */
(function () {
  'use strict';

  var TRACK_LABEL = {
    ai: 'AI × 퍼포먼스',
    pr: '홍보·마케팅',
    culture: '문화정책트렌드',
    briefing: '월·수·금 이메일 브리핑'
  };

  var SUBSCRIBE_ENDPOINT = 'https://script.google.com/macros/s/AKfycbw7UXMM7q2josIYW-xLZ_IM3AfcxOeiRY7Ylz6YaxIYUZVEET6fM2BOe_-p_npL8s8tIA/exec';

  var EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

  var MSG = {
    sending: '구독 신청을 보내고 있어요...',
    ok: '구독 신청이 완료됐어요. 다음 호부터 이메일로 보내 드릴게요.',
    duplicate: '이미 구독 중인 이메일이에요.',
    invalidEmail: '올바른 이메일 주소를 입력해 주세요.',
    noTracks: '관심 트랙을 하나 이상 선택해 주세요.',
    noConsent: '개인정보 수집·이용 동의가 필요해요.',
    noOverseas: '개인정보 국외 이전(Google Sheets, 미국) 동의가 필요해요.',
    busy: '지금 신청이 몰리고 있어요. 잠시 뒤 다시 시도해 주세요.',
    error: '지금은 신청을 접수하지 못했어요. 잠시 뒤 다시 시도하시거나 createtime2@kimic.kr 로 알려 주세요.',
    network: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
  };

  /* --------------------------------------------------------------------
     트랙 필터
     -------------------------------------------------------------------- */

  var grid = document.getElementById('cardGrid');
  var cards = Array.prototype.slice.call(document.querySelectorAll('.nr-card'));
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.filter-tab'));
  var empty = document.getElementById('gridEmpty');
  var summary = document.getElementById('resultSummary');
  var header = document.getElementById('nrHeader');

  function countFor(filter) {
    if (filter === 'all') { return cards.length; }
    return cards.filter(function (c) {
      return c.getAttribute('data-track') === filter;
    }).length;
  }

  function summaryFor(filter, shown) {
    if (filter === 'all') {
      var live = cards.filter(function (c) { return c.getAttribute('data-status') === 'live'; }).length;
      var soon = cards.filter(function (c) { return c.getAttribute('data-status') === 'soon'; }).length;
      return '발행 ' + live + '편 · 예고 ' + soon + '편';
    }
    var label = TRACK_LABEL[filter] || filter;
    return label + ' 기사 ' + shown + '편';
  }

  function applyFilter(filter) {
    var shown = 0;
    cards.forEach(function (card) {
      var match = filter === 'all' || card.getAttribute('data-track') === filter;
      card.hidden = (match === false);
      if (match) { shown = shown + 1; }
    });

    tabs.forEach(function (tab) {
      var on = tab.getAttribute('data-filter') === filter;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    if (empty) { empty.hidden = (shown > 0); }
    if (summary) { summary.textContent = summaryFor(filter, shown); }

    if (grid) {
      grid.classList.remove('is-entering');
      void grid.offsetWidth;
      grid.classList.add('is-entering');
    }
  }

  function syncUrl(filter) {
    try {
      var url = new URL(window.location.href);
      if (filter === 'all') {
        url.searchParams.delete('track');
      } else {
        url.searchParams.set('track', filter);
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (err) {
      /* file:// 등에서는 주소를 바꾸지 않고 필터만 적용합니다. */
    }
  }

  /* 탭 초기 숫자 채우기 */
  tabs.forEach(function (tab) {
    var filter = tab.getAttribute('data-filter');
    var badge = tab.querySelector('[data-count]');
    if (badge) { badge.textContent = countFor(filter); }
  });

  /* 탭 클릭 */
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var filter = tab.getAttribute('data-filter');
      applyFilter(filter);
      syncUrl(filter);
    });
  });

  /* 첫 필터: 주소의 ?track= 값을 읽어 바로 적용 */
  var initial = 'all';
  try {
    var params = new URLSearchParams(window.location.search);
    var wanted = params.get('track');
    var known = tabs.some(function (t) { return t.getAttribute('data-filter') === wanted; });
    if (known) { initial = wanted; }
  } catch (err) {
    initial = 'all';
  }
  applyFilter(initial);

  /* --------------------------------------------------------------------
     뉴스레터 구독 — 상태 표시 · 폼 검증 · 전송
     -------------------------------------------------------------------- */

  function setStatus(form, state, text) {
    var el = form.querySelector('.sub-status');
    if (!el) { return; }
    if (!text) {
      el.className = 'sub-status';
      el.removeAttribute('data-state');
      el.textContent = '';
      return;
    }
    el.className = 'sub-status is-on';
    el.setAttribute('data-state', state);
    el.textContent = text;
  }

  function syncChecks(form) {
    Array.prototype.forEach.call(form.querySelectorAll('.sub-check'), function (label) {
      var input = label.querySelector('input');
      if (!input) { return; }
      label.classList.toggle('is-checked', input.checked === true);
    });
  }

  function setupForm(form) {
    if (!form) { return; }
    var emailInput = form.querySelector('input[name="email"]');
    var consentInput = form.querySelector('input[name="consent"]');
    var overseasInput = form.querySelector('input[name="overseas"]');
    var honeypot = form.querySelector('input[name="website"]');
    var submitBtn = form.querySelector('.sub-submit');
    var sending = false;

    syncChecks(form);
    form.addEventListener('change', function () { syncChecks(form); });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (sending) { return; }

      var email = emailInput ? String(emailInput.value || '').trim() : '';
      var tracks = [];
      Array.prototype.forEach.call(form.querySelectorAll('input[name="tracks"]'), function (box) {
        if (box.checked) { tracks.push(box.value); }
      });
      var consent = !!(consentInput && consentInput.checked);
      var overseas = !!(overseasInput && overseasInput.checked);

      if (emailInput) { emailInput.removeAttribute('aria-invalid'); }

      if (email === '' || email.length > 254 || !EMAIL_RE.test(email)) {
        setStatus(form, 'error', MSG.invalidEmail);
        if (emailInput) {
          emailInput.setAttribute('aria-invalid', 'true');
          emailInput.focus();
        }
        return;
      }
      if (tracks.length === 0) {
        setStatus(form, 'error', MSG.noTracks);
        return;
      }
      if (!consent) {
        setStatus(form, 'error', MSG.noConsent);
        if (consentInput) { consentInput.focus(); }
        return;
      }
      if (!overseas) {
        setStatus(form, 'error', MSG.noOverseas);
        if (overseasInput) { overseasInput.focus(); }
        return;
      }

      var payload = {
        action: 'subscribe',
        email: email,
        tracks: tracks,
        consent: true,
        overseas: true,
        source: form.getAttribute('data-source') || 'newsroom',
        website: honeypot ? String(honeypot.value || '') : ''
      };

      sending = true;
      if (submitBtn) { submitBtn.disabled = true; }
      setStatus(form, 'busy', MSG.sending);

      function finish() {
        sending = false;
        if (submitBtn) { submitBtn.disabled = false; }
      }

      if (!SUBSCRIBE_ENDPOINT || SUBSCRIBE_ENDPOINT.indexOf('/macros/s/') === -1) {
        setStatus(form, 'error', MSG.error);
        finish();
        return;
      }

      fetch(SUBSCRIBE_ENDPOINT, {
        method: 'POST',
        mode: 'cors',
        redirect: 'follow',
        cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      }).then(function (res) {
        if (!res.ok) { throw new Error('http_' + res.status); }
        return res.text();
      }).then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (err) { data = null; }
        if (!data || typeof data !== 'object') {
          setStatus(form, 'error', MSG.error);
          return;
        }
        if (data.status === 'subscribed' || data.status === 'ignored') {
          setStatus(form, 'ok', MSG.ok);
          form.reset();
          syncChecks(form);
          return;
        }
        if (data.status === 'duplicate') {
          setStatus(form, 'dup', MSG.duplicate);
          return;
        }
        if (data.status === 'busy') {
          setStatus(form, 'busy', MSG.busy);
          return;
        }
        if (data.status === 'invalid' && data.message) {
          setStatus(form, 'error', String(data.message));
          return;
        }
        setStatus(form, 'error', MSG.error);
      }).catch(function () {
        setStatus(form, 'error', MSG.network);
      }).then(finish);
    });
  }

  setupForm(document.getElementById('subscribeForm'));
  setupForm(document.getElementById('subscribeFormModal'));

  /* --------------------------------------------------------------------
     뉴스레터 구독 — 모달 열기·닫기
     -------------------------------------------------------------------- */

  var modal = document.getElementById('subModal');
  var modalPanel = modal ? modal.querySelector('.sub-modal-panel') : null;
  var lastFocus = null;
  var modalTimer = null;

  function openModal(trigger) {
    if (!modal) {
      var target = document.getElementById('subscribe');
      if (target) { target.scrollIntoView(); }
      return;
    }
    lastFocus = trigger || document.activeElement;
    if (modalTimer) { window.clearTimeout(modalTimer); modalTimer = null; }
    modal.hidden = false;
    void modal.offsetWidth;
    modal.classList.add('is-open');
    document.documentElement.classList.add('sub-modal-open');
    window.setTimeout(function () {
      if (modalPanel) { modalPanel.focus(); }
    }, 40);
  }

  function closeModal() {
    if (!modal || modal.hidden === true) { return; }
    modal.classList.remove('is-open');
    document.documentElement.classList.remove('sub-modal-open');
    modalTimer = window.setTimeout(function () {
      if (modal.classList.contains('is-open') === false) { modal.hidden = true; }
    }, 260);
    if (lastFocus && typeof lastFocus.focus === 'function') { lastFocus.focus(); }
  }

  Array.prototype.slice.call(document.querySelectorAll('.js-subscribe')).forEach(function (btn) {
    btn.addEventListener('click', function (event) {
      event.preventDefault();
      openModal(btn);
    });
  });

  if (modal) {
    modal.addEventListener('click', function (event) {
      if (event.target.closest && event.target.closest('[data-sub-close]')) {
        closeModal();
      }
    });
  }

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      closeModal();
      return;
    }
    if (event.key !== 'Tab' || !modal || modal.hidden === true || !modal.classList.contains('is-open')) {
      return;
    }
    var focusables = Array.prototype.filter.call(
      modalPanel.querySelectorAll('input, button, a[href]'),
      function (el) { return el.tabIndex !== -1 && el.offsetParent !== null; }
    );
    if (focusables.length === 0) { return; }
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (event.shiftKey === true && (document.activeElement === first || document.activeElement === modalPanel)) {
      event.preventDefault();
      last.focus();
    } else if (event.shiftKey === false && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  /* --------------------------------------------------------------------
     스크롤 시 헤더 그림자
     -------------------------------------------------------------------- */

  function onScroll() {
    if (header === null) { return; }
    header.classList.toggle('is-scrolled', window.scrollY > 8);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();
