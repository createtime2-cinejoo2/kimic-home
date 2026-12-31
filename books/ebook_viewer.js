/* ==========================================================================
   KiMiC BOOKS · 전자책 미리보기 모달 뷰어 (무의존성, ES5 안전 문법)
   - 사용법: ebook_data.js → ebook_viewer.js 순서로 불러오면,
     [data-ebook-open="guide"] 또는 [data-ebook-open="essay"] 요소 클릭 시
     페이지 이동 없이 전면 팝업으로 책장을 넘기는 뷰어가 열린다.
   - 공개 API: window.KIMIC_EBOOK.open('guide' | 'essay') / close() / next() / prev()
   ========================================================================== */
(function () {
  'use strict';

  var SPREAD_MIN = 1024;
  var overlay = null;
  var bookEl = null;
  var stageEl = null;
  var countEl = null;
  var barEl = null;
  var prevBtn = null;
  var nextBtn = null;
  var closeBtn = null;
  var current = { id: null, data: null, mode: null, pages: [], views: [], index: 0 };
  var lastFocus = null;
  var touchStart = null;

  function base() {
    if (typeof window.KIMIC_EBOOK_BASE === 'string' && window.KIMIC_EBOOK_BASE) {
      return window.KIMIC_EBOOK_BASE;
    }
    var script = document.currentScript;
    if (script && script.src) {
      return script.src.substring(0, script.src.lastIndexOf('/') + 1);
    }
    return '';
  }

  function isOpen() {
    return !!(overlay && !overlay.hidden);
  }

  function isSpreadMode() {
    return window.matchMedia
      ? window.matchMedia('(min-width: ' + SPREAD_MIN + 'px)').matches
      : window.innerWidth >= SPREAD_MIN;
  }

  function el(tag, className, html) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (html !== undefined && html !== null) { node.innerHTML = html; }
    return node;
  }

  function buildPageElement(page, data) {
    var type = page.type || 'text';
    var htmlSrc = String(page.html || '').replace(/\{\{ASSET\}\}/g, base());
    var wrap = document.createElement('div');
    if (type === 'cover') {
      wrap.className = 'ebk-page ebk-page--cover';
      wrap.innerHTML = htmlSrc;
      wrap.setAttribute('aria-label', page.label || '표지');
      return wrap;
    }
    if (type === 'full') {
      wrap.className = 'ebk-page ebk-page--full';
    } else if (type === 'blank') {
      wrap.className = 'ebk-page ebk-page--blank';
    } else {
      wrap.className = 'ebk-page';
    }
    var inner = el('div', 'ebk-page-inner', htmlSrc);
    if (page.label) { wrap.setAttribute('aria-label', page.label); }
    wrap.appendChild(inner);
    return wrap;
  }

  function computeViews(mode, total) {
    var views = [];
    var i;
    if (mode === 'single') {
      for (i = 0; i < total; i += 1) { views.push([i]); }
      return views;
    }
    // 펼침면: 첫 화면은 표지 단독(1쪽), 그 뒤부터 2쪽씩
    views.push([0]);
    i = 1;
    while (i < total) {
      if (i + 1 < total) { views.push([i, i + 1]); i += 2; }
      else { views.push([i]); i += 1; }
    }
    return views;
  }

  function renderViews() {
    var total = current.pages.length;
    var mode = current.mode;
    var views = computeViews(mode, total);
    var i, j, view, idx;
    // 기존 view 비우기(쪽 요소는 pageEls에 그대로 보관)
    while (bookEl.firstChild) { bookEl.removeChild(bookEl.firstChild); }
    bookEl.setAttribute('data-layout', mode);
    current.views = [];
    for (i = 0; i < views.length; i += 1) {
      view = el('div', 'ebk-view');
      view.setAttribute('data-view', String(i));
      for (j = 0; j < views[i].length; j += 1) {
        idx = views[i][j];
        var pageNode = current.pageEls[idx];
        if (views[i].length === 2) {
          pageNode.classList.add(j === 0 ? 'ebk-page--left' : 'ebk-page--right');
          pageNode.classList.remove(j === 0 ? 'ebk-page--right' : 'ebk-page--left');
        } else {
          pageNode.classList.remove('ebk-page--left', 'ebk-page--right');
        }
        view.appendChild(pageNode);
      }
      if (views[i].length === 2) {
        var spine = el('div', 'ebk-spine');
        spine.setAttribute('aria-hidden', 'true');
        view.insertBefore(spine, view.children[1]);
      }
      // 현재 쪽이 들어 있는 view를 시작점으로
      current.views.push({ el: view, pages: views[i] });
      bookEl.appendChild(view);
    }
    // 현재 index(쪽 번호)를 포함하는 view 찾기
    var target = 0;
    for (i = 0; i < current.views.length; i += 1) {
      if (current.views[i].pages.indexOf(current.index) !== -1) { target = i; break; }
      if (current.views[i].pages[0] <= current.index) { target = i; }
    }
    showView(target, 'none');
  }

  function showView(viewIndex, direction) {
    var i;
    if (viewIndex < 0) { viewIndex = 0; }
    if (viewIndex > current.views.length - 1) { viewIndex = current.views.length - 1; }
    current.viewIndex = viewIndex;
    for (i = 0; i < current.views.length; i += 1) {
      var v = current.views[i].el;
      v.classList.remove('is-active', 'is-in-next', 'is-in-prev');
      v.setAttribute('aria-hidden', 'true');
    }
    var active = current.views[viewIndex];
    active.el.classList.add('is-active');
    active.el.removeAttribute('aria-hidden');
    if (direction === 'next' || direction === 'prev') {
      // 강제 리플로우로 애니메이션 재시작
      void active.el.offsetWidth;
      active.el.classList.add(direction === 'next' ? 'is-in-next' : 'is-in-prev');
    }
    current.index = active.pages[active.pages.length - 1];
    updateChrome();
    window.requestAnimationFrame(markScroll);
  }

  function markScroll() {
    if (!current.views || !current.views[current.viewIndex]) { return; }
    var pages = current.views[current.viewIndex].el.querySelectorAll('.ebk-page');
    for (var i = 0; i < pages.length; i += 1) {
      var inner = pages[i].querySelector('.ebk-page-inner');
      var can = !!(inner && inner.scrollHeight > inner.clientHeight + 4);
      pages[i].classList.toggle('is-scroll', can);
    }
  }

  function updateChrome() {
    var total = current.pages.length;
    var view = current.views[current.viewIndex];
    var first = view.pages[0] + 1;
    var last = view.pages[view.pages.length - 1] + 1;
    if (countEl) {
      countEl.textContent = (first === last ? String(first) : first + '–' + last) + ' / ' + total;
    }
    if (barEl) {
      barEl.style.width = Math.round((last / total) * 100) + '%';
    }
    if (prevBtn) { prevBtn.disabled = current.viewIndex <= 0; }
    if (nextBtn) { nextBtn.disabled = current.viewIndex >= current.views.length - 1; }
  }

  function go(delta) {
    if (!isOpen()) { return; }
    var nextIndex = current.viewIndex + delta;
    if (nextIndex < 0 || nextIndex > current.views.length - 1) { return; }
    showView(nextIndex, delta > 0 ? 'next' : 'prev');
  }

  function buildOverlay(data) {
    overlay = el('div', 'ebk-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '전자책 미리보기 — ' + data.title);
    overlay.hidden = true;
    overlay.style.setProperty('--ebk-accent', data.accent || '#F29324');
    overlay.style.setProperty('--ebk-accent-ink', data.accentInk || '#B25F08');

    var top = el('div', 'ebk-top');
    var left = el('div', 'ebk-top-left');
    left.appendChild(el('span', 'ebk-brand', 'KiMiC BOOKS · 미리보기'));
    left.appendChild(el('span', 'ebk-booktitle', data.title));
    var right = el('div', 'ebk-top-right');
    var full = el('a', 'ebk-fulllink', '<span class="ebk-lf-full">전체 페이지로 보기</span><span class="ebk-lf-short">전체</span><span aria-hidden="true">→</span>');
    full.href = base() + (data.pageUrl || '');
    right.appendChild(full);
    closeBtn = el('button', 'ebk-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '전자책 닫기');
    right.appendChild(closeBtn);
    top.appendChild(left);
    top.appendChild(right);

    stageEl = el('div', 'ebk-stage');
    prevBtn = el('button', 'ebk-nav ebk-prev', '‹');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', '이전 쪽');
    nextBtn = el('button', 'ebk-nav ebk-next', '›');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', '다음 쪽');
    bookEl = el('div', 'ebk-book');
    bookEl.setAttribute('data-layout', 'spread');
    stageEl.appendChild(prevBtn);
    stageEl.appendChild(bookEl);
    stageEl.appendChild(nextBtn);

    var bottom = el('div', 'ebk-bottom');
    var prog = el('div', 'ebk-progress');
    prog.setAttribute('aria-hidden', 'true');
    barEl = el('i');
    prog.appendChild(barEl);
    countEl = el('span', 'ebk-count');
    countEl.setAttribute('aria-live', 'polite');
    var hint = el('span', 'ebk-keyhint', '← → 키로 넘기기 · ESC 닫기');
    bottom.appendChild(prog);
    bottom.appendChild(countEl);
    bottom.appendChild(hint);

    overlay.appendChild(top);
    overlay.appendChild(stageEl);
    overlay.appendChild(bottom);

    overlay.addEventListener('click', function (event) {
      if (event.target === overlay || event.target === stageEl) { close(); }
    });
    closeBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', function () { go(-1); });
    nextBtn.addEventListener('click', function () { go(1); });
    stageEl.addEventListener('touchstart', function (event) {
      if (!event.touches || event.touches.length !== 1) { return; }
      touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    stageEl.addEventListener('touchend', function (event) {
      if (!touchStart || !event.changedTouches || event.changedTouches.length !== 1) { return; }
      var dx = event.changedTouches[0].clientX - touchStart.x;
      var dy = event.changedTouches[0].clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy)) { return; }
      go(dx < 0 ? 1 : -1);
    }, { passive: true });

    document.body.appendChild(overlay);
  }

  function open(id) {
    var data = (window.KIMIC_EBOOK_DATA || {})[id];
    if (!data) { return; }
    if (isOpen()) { close(true); }
    lastFocus = document.activeElement;
    current.id = id;
    current.data = data;
    current.mode = isSpreadMode() ? 'spread' : 'single';
    current.index = 0;
    if (!overlay) { buildOverlay(data); }
    overlay.style.setProperty('--ebk-accent', data.accent || '#F29324');
    overlay.style.setProperty('--ebk-accent-ink', data.accentInk || '#B25F08');
    // 껍데기 문구 갱신
    var titleEl = overlay.querySelector('.ebk-booktitle');
    if (titleEl) { titleEl.textContent = data.title; }
    var linkEl = overlay.querySelector('.ebk-fulllink');
    if (linkEl) { linkEl.href = base() + (data.pageUrl || ''); }
    overlay.setAttribute('aria-label', '전자책 미리보기 — ' + data.title);
    // 쪽 생성
    var i;
    current.pages = data.pages || [];
    current.pageEls = [];
    for (i = 0; i < current.pages.length; i += 1) {
      current.pageEls.push(buildPageElement(current.pages[i], data));
    }
    renderViews();
    overlay.hidden = false;
    document.documentElement.classList.add('ebk-lock');
    // 표시 직후 opacity 전환
    window.requestAnimationFrame(function () {
      if (overlay) { overlay.classList.add('is-open'); }
    });
    if (closeBtn) { closeBtn.focus({ preventScroll: true }); }
    document.addEventListener('keydown', onKeydown, true);
    window.addEventListener('resize', onResize);
  }

  function close(silent) {
    if (!overlay || overlay.hidden) { return; }
    overlay.classList.remove('is-open');
    document.removeEventListener('keydown', onKeydown, true);
    window.removeEventListener('resize', onResize);
    document.documentElement.classList.remove('ebk-lock');
    overlay.hidden = true;
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (err) { /* noop */ }
    }
    if (!silent) {
      try {
        document.dispatchEvent(new CustomEvent('kimic-ebook-close', { detail: { id: current.id } }));
      } catch (err) { /* noop */ }
    }
  }

  function onResize() {
    if (!isOpen()) { return; }
    var mode = isSpreadMode() ? 'spread' : 'single';
    if (mode === current.mode) { return; }
    current.mode = mode;
    renderViews();
  }

  function focusables() {
    if (!overlay) { return []; }
    var list = overlay.querySelectorAll('a[href], button:not([disabled])');
    return Array.prototype.slice.call(list);
  }

  function onKeydown(event) {
    if (!isOpen()) { return; }
    var key = event.key;
    if (key === 'Escape') { event.preventDefault(); close(); return; }
    if (key === 'ArrowRight' || key === 'PageDown') { event.preventDefault(); go(1); return; }
    if (key === 'ArrowLeft' || key === 'PageUp') { event.preventDefault(); go(-1); return; }
    if (key === 'Home') { event.preventDefault(); showView(0, 'prev'); return; }
    if (key === 'End') { event.preventDefault(); showView(current.views.length - 1, 'next'); return; }
    if (key === 'Tab') {
      var items = focusables();
      if (!items.length) { return; }
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !overlay.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    }
  }

  function autoBindCards() {
    // 홈(#books)의 기존 카드에 표식이 없어도 바로 열리도록 자동 연결한다.
    var map = [['.book--guide', 'guide'], ['.book--essay', 'essay']];
    for (var i = 0; i < map.length; i += 1) {
      var nodes = document.querySelectorAll(map[i][0]);
      for (var j = 0; j < nodes.length; j += 1) {
        if (!nodes[j].getAttribute('data-ebook-open')) {
          nodes[j].setAttribute('data-ebook-open', map[i][1]);
        }
      }
    }
  }

  function bindTriggers() {
    autoBindCards();
    document.addEventListener('click', function (event) {
      var node = event.target;
      var trigger = null;
      while (node && node !== document) {
        if (node.getAttribute && node.getAttribute('data-ebook-open')) { trigger = node; break; }
        node = node.parentNode;
      }
      if (!trigger) { return; }
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
      event.preventDefault();
      open(trigger.getAttribute('data-ebook-open'));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindTriggers);
  } else {
    bindTriggers();
  }

  window.KIMIC_EBOOK = {
    open: open,
    close: close,
    next: function () { go(1); },
    prev: function () { go(-1); },
    isOpen: isOpen
  };
})();
