/* Ovente Liquid theme — vanilla JS: quick view, variants, cart, wishlist, carousel */
(function () {
  'use strict';
  var OV = window.OV || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function toast(msg) {
    var t = $('[data-toast]');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2200);
  }

  function money(cents) {
    var f = OV.moneyFormat || '${{amount}}';
    var n = (cents / 100).toFixed(2);
    var withComma = n.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return f.replace(/\{\{\s*(\w+)\s*\}\}/, function (_, k) {
      if (k === 'amount_no_decimals') return Math.round(cents / 100).toString();
      if (k === 'amount_with_comma_separator') return n.replace('.', ',');
      return withComma;
    });
  }

  /* ---------- Cart ---------- */
  function refreshCartCount() {
    fetch(OV.routes.cartJs, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (c) {
        $$('[data-cart-count]').forEach(function (el) {
          el.textContent = c.item_count;
          el.setAttribute('data-zero', c.item_count === 0 ? 'true' : 'false');
          var a = el.closest('a'); if (a) a.setAttribute('aria-label', 'Cart, ' + c.item_count + (c.item_count === 1 ? ' item' : ' items'));
        });
      }).catch(function () {});
  }

  function addToCart(variantId, qty, btn) {
    if (!variantId) return Promise.resolve();
    if (btn) btn.disabled = true;
    return fetch(OV.routes.cartAdd + '.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ items: [{ id: variantId, quantity: qty || 1 }] })
    }).then(function (r) {
      return r.json().then(function (d) { if (!r.ok) throw new Error(d.description || 'Error'); return d; });
    }).then(function () {
      toast(OV.strings.added); refreshCartCount();
    }).catch(function (e) { toast(e.message); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  /* ---------- Wishlist (localStorage, per browser) ---------- */
  var WK = 'ov_wishlist';
  function getWish() { try { return JSON.parse(localStorage.getItem(WK) || '[]'); } catch (e) { return []; } }
  function setWish(a) { try { localStorage.setItem(WK, JSON.stringify(a)); } catch (e) {} paintWish(); }
  function paintWish() {
    var w = getWish();
    $$('[data-wish-count]').forEach(function (el) { el.textContent = w.length; el.setAttribute('data-zero', w.length ? 'false' : 'true'); });
    $$('[data-wish]').forEach(function (b) { b.classList.toggle('is-on', w.indexOf(b.getAttribute('data-wish')) > -1); });
  }
  function toggleWish(h) {
    var w = getWish(), i = w.indexOf(h);
    if (i > -1) w.splice(i, 1); else w.push(h);
    setWish(w);
  }

  /* ---------- Pager (Reviews, Best Sellers) ----------
     [data-pager="N"] shows N items of .ov-pager__grid at a time (wraps around). Next: the page slides out left and the
     next slides in from the right; Prev mirrors it. Always slides (owner's choice), even with reduced motion.
     Every page shares the same grid cells (see CSS), so the section height never changes. */
  function initPagers(root) {
    $$('[data-pager]', root).forEach(function (stage) {
      // Optional data-pager-mobile="N": items per page on phones (< 768px), e.g. Best Sellers 2 instead of 4.
      // data-pager-mobile="swipe": no paging on phones; the row scrolls sideways (CSS) and [data-hint] fades
      // show on whichever side still has cards.
      var phone = window.matchMedia('(max-width: 767px)');
      var grid = $('.ov-pager__grid', stage), items = grid.children;
      var per, pages, page = 0, busy = false;
      function measure() {
        var mob = phone.matches && stage.getAttribute('data-pager-mobile');
        per = mob === 'swipe' ? items.length : Number(mob || stage.getAttribute('data-pager')) || 3;
        pages = Math.ceil(items.length / per);
        page = 0;
      }
      function show() { for (var i = 0; i < items.length; i++) items[i].classList.toggle('is-hidden', Math.floor(i / per) !== page); }
      measure();
      if (phone.addEventListener) phone.addEventListener('change', function () { measure(); show(); toggleArrows(); });
      function slide(from, to) {
        return grid.animate([{ transform: 'translate3d(' + from + '%,0,0)' }, { transform: 'translate3d(' + to + '%,0,0)' }],
          { duration: 340, easing: from ? 'cubic-bezier(0,0,.2,1)' : 'cubic-bezier(.4,0,1,1)' }).finished;
      }
      function toggleArrows() { $$('[data-page-dir]', stage).forEach(function (b) { b.hidden = pages < 2; }); }
      show();
      toggleArrows();
      var hints = $$('[data-hint]', stage);
      function fitHints() {
        var left = grid.scrollLeft, rest = grid.scrollWidth - grid.clientWidth - left;
        hints.forEach(function (h) { h.hidden = h.getAttribute('data-hint') === '-1' ? left < 2 : rest < 2; });
      }
      if (hints.length) { fitHints(); grid.addEventListener('scroll', fitHints, { passive: true }); window.addEventListener('resize', fitHints); }
      $$('[data-page-dir]', stage).forEach(function (b) {
        b.addEventListener('click', function () {
          if (busy) return;
          busy = true;
          var dir = Number(b.getAttribute('data-page-dir'));
          page = (page + dir + pages) % pages;
          slide(0, -dir * 100).then(function () { show(); return slide(dir * 100, 0); })
            .then(function () { busy = false; }, function () { busy = false; });
        });
      });
    });
  }

  /* ---------- Best Sellers: swap in the full tagged list (see comment in ovente-best-sellers.liquid) ---------- */
  function initBest(root) {
    $$('[data-best-src]', root).forEach(function (sec) {
      fetch(sec.getAttribute('data-best-src')).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
        var fresh = new DOMParser().parseFromString(html, 'text/html').querySelector('.ov-best__stage');
        var old = $('.ov-best__stage', sec);
        if (!fresh || !old || $('.ov-pager__grid', fresh).children.length <= $('.ov-pager__grid', old).children.length) return;
        old.replaceWith(fresh);
        initPagers(sec); paintWish();
      }).catch(function () {});
    });
  }

  /* ---------- Product detail (modal + page) ---------- */
  function initProduct(root) {
    var pd = $('[data-pd]', root);
    if (!pd || pd.__init) return;
    pd.__init = true;
    var data = JSON.parse($('[data-pd-json]', pd).textContent);
    var state = { vid: data.selected, mode: 'photos', img: null };
    var view = $('[data-pd-view]', pd);

    function variant() { return data.variants.filter(function (v) { return v.id === state.vid; })[0] || data.variants[0]; }

    function showImage(src) {
      state.img = src; state.mode = 'photos';
      view.innerHTML = '<img alt="" src="' + src + '">';
      $$('[data-thumb]', pd).forEach(function (t) { t.classList.toggle('is-active', t.getAttribute('data-thumb') === src); });
      if (videoThumb) videoThumb.classList.remove('is-active');
    }

    // YouTube id from a full URL or a bare 11-char id; '' if it isn't one.
    function ytId(raw) {
      var s = raw ? String(raw).trim() : '';
      var m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
      if (m) s = m[1];
      return /^[\w-]{11}$/.test(s) ? s : '';
    }
    var videoThumb = $('[data-video-thumb]', pd);
    var videoId = videoThumb ? ytId(videoThumb.getAttribute('data-video')) : '';
    if (videoThumb) {
      if (videoId) $('img', videoThumb).src = 'https://img.youtube.com/vi/' + videoId + '/hqdefault.jpg';
      else { videoThumb.hidden = true; } // no video: hide the slot rather than show a dead button
    }

    function paint() {
      var v = variant();
      var price = $('[data-price]', pd), cmp = $('[data-compare]', pd), save = $('[data-save]', pd);
      price.textContent = money(v.price);
      if (v.compare && v.compare > v.price) {
        cmp.textContent = money(v.compare); cmp.hidden = false;
        save.textContent = 'Save ' + Math.round((1 - v.price / v.compare) * 100) + '%'; save.hidden = false;
      } else { cmp.hidden = true; save.hidden = true; }
      var name = $('[data-finish-name]', pd); if (name) name.textContent = v.option1 || '';
      $$('[data-vid]', pd).forEach(function (s) {
        var on = Number(s.getAttribute('data-vid')) === v.id;
        s.classList.toggle('is-active', on); s.setAttribute('aria-pressed', String(on));
      });
      var vin = $('[data-variant-input]', pd); if (vin) vin.value = v.id;
      var add = $('[data-add]', pd);
      add.disabled = !v.available;
      add.textContent = v.available ? add.getAttribute('data-label') : add.getAttribute('data-sold');
      if (v.image) showImage(v.image);
    }

    pd.addEventListener('click', function (e) {
      var sw = e.target.closest('[data-vid]');
      if (sw && !sw.disabled) {
        state.vid = Number(sw.getAttribute('data-vid')); paint();
        // Product page only (not Quick View): keep ?variant= in the URL so the chosen finish can be linked/shared.
        if (!pd.closest('.ov-modal') && history.replaceState) {
          var u = new URL(location.href); u.searchParams.set('variant', state.vid); history.replaceState(null, '', u);
        }
        return;
      }
      var th = e.target.closest('[data-thumb]');
      if (th) { showImage(th.getAttribute('data-thumb')); return; }
      var tab = e.target.closest('[data-dtab]');
      if (tab) {
        tab.closest('.ov-pd__details').setAttribute('data-active', tab.getAttribute('data-dtab'));
        $$('[data-dtab]', pd).forEach(function (b) { b.setAttribute('aria-selected', String(b === tab)); });
        return;
      }
      if (e.target.closest('[data-nolink]')) { e.preventDefault(); toast('Link not set yet'); return; }
      if (e.target.closest('[data-video-thumb]') && videoId) {
        $$('[data-thumb]', pd).forEach(function (t) { t.classList.remove('is-active'); });
        videoThumb.classList.add('is-active'); state.mode = 'video';
        view.innerHTML = '<iframe src="https://www.youtube.com/embed/' + videoId + '?autoplay=1&playsinline=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen title="Product video"></iframe>';
        return;
      }
    });
    pd.addEventListener('submit', function (e) {
      if (!e.target.matches('[data-add-form]')) return;
      e.preventDefault(); addToCart(state.vid, 1, $('[data-add]', pd));
    });

    // Hover a thumbnail to preview it (mouse devices only; touch keeps tap-to-switch).
    // Not while a video is playing: brushing past a thumbnail used to swap the video out; a click still switches.
    if (window.matchMedia && matchMedia('(hover: hover)').matches) {
      pd.addEventListener('mouseover', function (e) {
        var th = e.target.closest('[data-thumb]');
        if (th && state.mode !== 'video' && !th.classList.contains('is-active')) showImage(th.getAttribute('data-thumb'));
      });
    }

    if (data.images.length) showImage(data.images[0]);
    paint();

    // Thumbnail-row swipe hints (CSS only shows them in the Quick View on phones): each one shows while
    // more thumbnails are hidden on its side of the row.
    var thumbs = $('.ov-pd__thumbs', pd), tarrows = $$('[data-tscroll]', pd);
    function fitArrows() {
      var left = thumbs.scrollLeft, rest = thumbs.scrollWidth - thumbs.clientWidth - left;
      tarrows.forEach(function (a) { a.hidden = a.getAttribute('data-tscroll') === '-1' ? left < 2 : rest < 2; });
    }
    if (thumbs && tarrows.length) { fitArrows(); thumbs.addEventListener('scroll', fitArrows, { passive: true }); window.addEventListener('resize', fitArrows); }

  }

  /* ---------- Quick view modal ---------- */
  var modal;
  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'ov-modal';
    modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = '<button class="ov-modal__close" aria-label="' + (OV.strings.close || 'Close') + '" type="button">&#10005;</button><div class="ov-modal__panel" data-modal-body></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal || e.target.closest('.ov-modal__close')) closeModal();
    });
    return modal;
  }
  function openModal(url) {
    var m = ensureModal();
    var body = $('[data-modal-body]', m);
    body.innerHTML = '<div class="ov-loading">Loading…</div>';
    m.classList.add('is-open'); document.body.classList.add('is-locked');
    // Move focus into the dialog (back to the opener on close) so keyboard users and agents read the product, not the page behind.
    m.__opener = document.activeElement; $('.ov-modal__close', m).focus();
    var sep = url.indexOf('?') > -1 ? '&' : '?';
    fetch(url + sep + 'view=quickview').then(function (r) { return r.text(); }).then(function (html) {
      body.innerHTML = html; initProduct(body); paintWish();
      var h = $('.ov-pd__title', body); m.removeAttribute('aria-labelledby');
      if (h) { h.id = 'ov-modal-title'; m.setAttribute('aria-labelledby', h.id); }
      // Shrink the one-line title to fit (28px down to 14px; the CSS ellipsis covers anything longer).
      // ponytail: sized once on open, not re-fitted on window resize.
      var t = $('[data-fit-title]', body);
      if (t && t.scrollWidth > t.clientWidth) t.style.fontSize = Math.max(14, Math.floor(28 * t.clientWidth / t.scrollWidth)) + 'px';
    }).catch(function () { window.location.href = url; });
  }
  function closeModal() {
    if (!modal) return;
    if (!modal.classList.contains('is-open')) return;
    modal.classList.remove('is-open'); document.body.classList.remove('is-locked');
    if (modal.__opener && modal.__opener.focus) modal.__opener.focus();
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeModal(); closeMega(); toggleDrawer(false); } });

  /* ---------- "Our Products" accordion: open on hover (mouse devices only; touch keeps tap) ---------- */
  if (window.matchMedia && matchMedia('(hover: hover)').matches) {
    document.addEventListener('mouseover', function (e) {
      var cat = e.target.closest && e.target.closest('.ov-cat');
      if (!cat || cat.classList.contains('is-active')) return;
      if (!matchMedia('(min-width: 900px)').matches) return; // mobile layout (stacked bars): click only
      var row = cat.parentNode.children;
      for (var i = 0; i < row.length; i++) row[i].classList.toggle('is-active', row[i] === cat);
    });
  }

  /* ---------- Header mega menu + mobile drawer ---------- */
  var megaTimer;
  var canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;

  function closeMega(except) {
    $$('[data-mega-panel]').forEach(function (p) {
      if (p === except) return;
      p.classList.remove('is-open');
      var b = $('[data-mega="' + p.getAttribute('data-mega-panel') + '"]');
      if (b) b.setAttribute('aria-expanded', 'false');
    });
  }

  function openMega(key) {
    var panel = $('[data-mega-panel="' + key + '"]');
    if (!panel) return;
    closeMega(panel);
    panel.classList.add('is-open');
    var b = $('[data-mega="' + key + '"]');
    if (b) b.setAttribute('aria-expanded', 'true');
    alignMega(panel, b);
  }

  // Start the sub-category columns under their own menu item; pull left only as far as needed
  // so every column keeps at least 110px before the right edge.
  function alignMega(panel, b) {
    var inner = $('.ov-mega__inner', panel), header = $('[data-header]');
    if (!inner || !b || !header || !b.offsetParent) return;
    var hb = header.getBoundingClientRect();
    var n = $$('.ov-navcol', inner).length;
    var need = n * 110 + (n - 1) * 48 + parseFloat(getComputedStyle(inner).paddingRight);
    var left = Math.min(b.getBoundingClientRect().left - hb.left, hb.width - need);
    inner.style.setProperty('--sub-left', Math.max(0, Math.round(left)) + 'px');
  }

  function toggleDrawer(open) {
    var d = $('[data-drawer]');
    if (!d) return;
    d.classList.toggle('is-open', open);
    document.body.classList.toggle('is-locked', open);
    var t = $('[data-drawer-toggle]');
    if (t) t.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  // The nav is centred, so its left edge moves with the viewport. Measure it and hand
  // it to the mega panels as --nav-left so their contents line up under the first item.
  function syncNavOffset() {
    var header = $('[data-header]');
    if (!header) return;
    var list = $('.ov-nav__list', header);
    if (!list || !list.offsetParent) { header.style.removeProperty('--nav-left'); return; }
    var left = Math.round(list.getBoundingClientRect().left - header.getBoundingClientRect().left);
    if (left > 0) header.style.setProperty('--nav-left', left + 'px');
    else header.style.removeProperty('--nav-left');
  }

  var navSyncQueued = false;
  function queueNavSync() {
    if (navSyncQueued) return;
    navSyncQueued = true;
    requestAnimationFrame(function () { navSyncQueued = false; syncNavOffset(); });
  }
  window.addEventListener('resize', queueNavSync);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueNavSync).catch(function () {});

  function initHeader(root) {
    var header = $('[data-header]', root) || $('[data-header]');
    if (!header || header.__nav) return;
    header.__nav = true;
    $$('[data-mega]', header).forEach(function (btn) {
      btn.addEventListener('pointerenter', function () {
        clearTimeout(megaTimer);
        if (canHover) openMega(btn.getAttribute('data-mega'));
      });
      btn.addEventListener('focus', function () { openMega(btn.getAttribute('data-mega')); });
    });
    $$('[data-mega-panel]', header).forEach(function (p) {
      p.addEventListener('pointerenter', function () { clearTimeout(megaTimer); });
    });
    // Top-level links without a dropdown (e.g. ProntoFill) close any open dropdown on hover/focus.
    $$('a.ov-nav__link', header).forEach(function (a) {
      a.addEventListener('pointerenter', function () { clearTimeout(megaTimer); closeMega(); });
      a.addEventListener('focus', function () { closeMega(); });
    });
    header.addEventListener('pointerleave', function () {
      megaTimer = setTimeout(function () { closeMega(); }, 160);
    });
    header.addEventListener('focusout', function (e) {
      if (!header.contains(e.relatedTarget)) closeMega();
    });
    syncNavOffset();
  }

  /* ---------- Global click delegation ---------- */
  document.addEventListener('click', function (e) {
    var mb = e.target.closest('[data-mega]');
    if (mb) {
      e.preventDefault();
      var key = mb.getAttribute('data-mega');
      var panel = $('[data-mega-panel="' + key + '"]');
      var isOpen = panel && panel.classList.contains('is-open');
      if (isOpen && !canHover) closeMega();
      else if (!isOpen) openMega(key);
      return;
    }
    if (e.target.closest('[data-mega-close]')) { e.preventDefault(); closeMega(); return; }
    if (e.target.closest('[data-drawer-toggle]')) { e.preventDefault(); toggleDrawer(true); return; }
    if (e.target.closest('[data-drawer-close]')) { e.preventDefault(); toggleDrawer(false); return; }
    if (e.target.closest('[data-mode-toggle]')) {
      e.preventDefault();
      var root = document.documentElement, next = root.getAttribute('data-mode') === 'dark' ? 'light' : 'dark';
      root.classList.add('ov-mode-anim');
      root.setAttribute('data-mode', next);
      try { localStorage.setItem('ov_mode', next); } catch (x) {}
      var tc = document.querySelector('meta[name="theme-color"]');
      if (tc) tc.setAttribute('content', next === 'dark' ? '#0C0D0E' : '#FFFFFF');
      setTimeout(function () { root.classList.remove('ov-mode-anim'); }, 400);
      return;
    }
    var acc = e.target.closest('[data-acc]');
    if (acc) {
      e.preventDefault();
      var exp = acc.getAttribute('aria-expanded') === 'true';
      acc.setAttribute('aria-expanded', exp ? 'false' : 'true');
      var sub = acc.nextElementSibling;
      if (sub) sub.classList.toggle('is-open', !exp);
      return;
    }
    var more = e.target.closest('[data-colors-more]');
    if (more) { // product card: show every colour circle in the same column
      e.preventDefault();
      more.parentNode.classList.add('is-open');
      more.hidden = true;
      return;
    }
    var cat = e.target.closest('.ov-cat');
    if (cat && !cat.classList.contains('is-active')) {
      e.preventDefault(); // accordion: first click expands, click on the open panel follows its link
      var row = cat.parentNode.children;
      for (var i = 0; i < row.length; i++) row[i].classList.toggle('is-active', row[i] === cat);
    }
    if (!e.target.closest('.ov-header')) closeMega();
    var qv = e.target.closest('[data-quickview]');
    if (qv) { e.preventDefault(); openModal(qv.getAttribute('data-quickview')); return; }
    var w = e.target.closest('[data-wish]');
    if (w) { e.preventDefault(); toggleWish(w.getAttribute('data-wish')); return; }
    var ac = e.target.closest('[data-quick-add]');
    if (ac) { e.preventDefault(); addToCart(Number(ac.getAttribute('data-quick-add')), 1, ac); return; }
  });

  /* Drop the media loader (theme.css) once the banner/slide/hero image or video is ready. */
  function initLoaders(root) {
    root.querySelectorAll('.ov-pbanner, .ov-slide, .ov-hero, .ov-mv__media, .ov-tiles__item, .ov-tiles__wide, .ov-mb6__item, .ov-pf1__media').forEach(function (box) {
      var m = box.querySelector(':scope > video, :scope > img:not([class*="__mark"])');
      function done() { box.classList.add('is-loaded'); }
      if (!m) return done();
      if (m.tagName === 'VIDEO' ? m.readyState >= 2 : m.complete && m.naturalWidth) return done();
      m.addEventListener(m.tagName === 'VIDEO' ? 'loadeddata' : 'load', done, { once: true });
      m.addEventListener('error', done, { once: true });
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    initLoaders(document); initPagers(document); initBest(document); initProduct(document); initHeader(document); paintWish();
  });
  document.addEventListener('shopify:section:load', function (e) { initLoaders(e.target); initPagers(e.target); initBest(e.target); initProduct(e.target); initHeader(e.target); paintWish(); });
})();
