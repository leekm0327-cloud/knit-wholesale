/* 니트커피 쇼핑몰 화면 통일. 주문·결제 기능은 카페24 것을 그대로 쓰고 보이는 모양만 바꾼다.
   Wholesale 관리자의 '쇼핑몰 정비'에서 켜고 끈다. 끄면 바로 예전 화면으로 돌아간다. */
(function () {
  'use strict';
  /* 새 디자인(포레스트) 미리보기. 주소 뒤에 ?knit=forest 를 붙여 연 사람에게만 보이고, ?knit=off 로 끈다. */
  if (window.knitShop) return;
  try {
    var q = (location.search.match(/[?&]knit=(forest|off)/) || [])[1];
    if (q === 'forest') sessionStorage.setItem('knitForest', '1');
    if (q === 'off') sessionStorage.removeItem('knitForest');
    if (sessionStorage.getItem('knitForest') === '1' && document.readyState === 'loading') {
      var me = document.currentScript.src, base = me.replace(/knit-shop\.js.*$/, 'forest/'), old = document.querySelector('link[href*="/shop/knit-shop.css"]');
      if (old) old.parentNode.removeChild(old);
      document.write('<link rel="stylesheet" href="' + base + 'knit-shop.css"><script src="' + base + 'knit-shop.js"><\/script>');
      return;
    }
  } catch (e) { /* 저장 공간을 쓸 수 없으면 지금 디자인을 그대로 보여 준다 */ }
  if (window.self !== window.top) return; // '빠른 담기' 창 안에서는 동작하지 않는다
  var root = document.documentElement;
  root.classList.add('kc');

  var PARTNER = 'https://partner.knitcoffee.co.kr/';
  var FREE_SHIPPING = 40000; // 무료 배송 기준 금액이 바뀌면 여기도 고친다
  var UP = document.currentScript.src.replace(/knit-shop\.js.*$/, ''); // 사진도 이 파일과 같은 곳에 있다
  var LOGO = UP + 'knit-logo.svg';
  var STORE_PHOTO = UP + 'store.webp';
  var RETURN_TO = '서울특별시 중구 소월로2길 30, 남산트라팰리스 상가동 107호 니트커피<br>연락처: 010-2918-9270 (평일 09:00–17:00)<br>보내시기 전에 고객센터로 먼저 연락해 주세요. 접수 후 반송 방법을 안내해 드립니다.';
  var RETURN_COST = '※ 단순 변심으로 교환이나 반품을 하실 경우 반송 비용은 고객님께서 부담하셔야 합니다. 상품이 잘못 배송되었거나 상품에 문제가 있는 경우에는 니트커피가 부담합니다.';
  var COTTON = [['로스팅', 'Medium Dark'], ['브라질', 'Cerrado Fine Cup · Natural', '40%'], ['콜롬비아', 'Huila Palermo · Washed', '30%'], ['과테말라', 'Blue Ayarza · Natural', '30%']];
  var SILK = [['로스팅', 'Medium Light'], ['에티오피아', 'Nigusse Gemeda · Natural', '85%'], ['에티오피아', 'Bombe · Washed', '15%']];
  var BREW = ['드립백 위쪽을 점선을 따라 뜯고 양쪽 걸이를 펼쳐 컵에 걸어 주세요.', '91–94°C의 물 40ml로 커피를 골고루 적신 뒤 30초간 기다려 주세요.', '남은 물 160ml를 나누어 붓고 물이 다 빠지면 드립백을 빼 주세요.'];
  // 상품 번호별 표시 이름과 설명. 가격은 항상 카페24 값을 쓴다.
  // img: 글로 바꿔 보여 줄 설명 그림(PC용, 휴대폰용). 관리자에서 그림을 바꾸면 새 그림이 그대로 나온다.
  var P = {
    11: { n: 'COTTON BLEND', t: 'Cotton Blend', k: '코튼 블렌드', s: '200g · 1kg', d: '고소한 견과류, 균형 잡힌 단맛', from: 1, img: ['knit-cotton-v8.png', '84e49d35f9195737dab1f665ace32e3e'], say: '견과류의 고소함과 부드러운 바디감이<br>균형을 이루는 블렌드입니다.', rows: COTTON },
    26: { n: 'SILK BLEND', t: 'Silk Blend', k: '실크 블렌드', s: '200g · 1kg', d: '열대과일, 과즙의 단맛', from: 1, img: ['own-silk-200g.png', 'dde4886c295a3f9fdd001764cd05d1a2'], say: '달콤한 복숭아와 잘 익은 망고의 향미에<br>부드러운 캐러멜 여운을 담은 블렌드입니다.', rows: SILK },
    28: { n: 'DECAF', t: 'Decaffeine', k: '디카페인', s: '200g · 1kg', d: '비스킷, 캐러멜, 흑설탕', from: 1, img: ['own-decaf-200g.png', 'bd8328bee81e07069d245400d8ffa962'], say: '비스킷 같은 고소함에 캐러멜과 흑설탕의<br>달콤한 마무리가 어우러지는 디카페인 커피입니다.', rows: [['로스팅', 'Medium Dark'], ['지역', 'Colombia, Tablon de Gomez'], ['고도', '1,800–2,100 m'], ['품종', 'Pink Bourbon'], ['가공', 'Washed & Water-EA']] },
    24: { n: 'COTTON DRIP BAG', t: 'Cotton Drip Bag', k: '코튼 드립백', s: '10g · 6개입', d: '견과류의 고소함', img: ['cotton-drip-6-full.png', '298aa25014252013516ab3a1bee49999'], say: '견과류의 고소함과 부드러운<br>바디감이 어우러집니다.', rows: COTTON, brew: 1 },
    38: { n: 'COTTON DRIP BAG', t: 'Cotton Drip Bag', k: '코튼 드립백', s: '10g · 10개입', d: '견과류의 고소함', img: ['cotton-drip-10-full.png', 'a525be544ed809d9fdbd5c83c167b12a'], say: '견과류의 고소함과 부드러운<br>바디감이 어우러집니다.', rows: COTTON, brew: 1 },
    25: { n: 'SILK DRIP BAG', t: 'Silk Drip Bag', k: '실크 드립백', s: '10g · 6개입', d: '열대과일, 과즙의 단맛', img: ['silk-drip-6-full.png', 'febe77825e0e1bc9fe56fa0ce892b7b0'], say: '복숭아와 잘 익은 망고의 달콤함<br>뒤로 캐러멜의 여운이 남습니다.', rows: SILK, brew: 1 },
    39: { n: 'SILK DRIP BAG', t: 'Silk Drip Bag', k: '실크 드립백', s: '10g · 10개입', d: '열대과일, 과즙의 단맛', img: ['silk-drip-10-full.png', 'e5eac64a574a2a2c0707fa55275443bf'], say: '복숭아와 잘 익은 망고의 달콤함<br>뒤로 캐러멜의 여운이 남습니다.', rows: SILK, brew: 1 },
    40: { n: 'MARKET BAG', t: 'Market Bag', k: '마켓백', s: '카키 · 화이트', d: '튼튼한 캔버스 가방' }
  };
  var ORDER = [11, 26, 28, 24, 38, 25, 39, 40];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(s) { return parseInt(String(s || '').replace(/[^\d]/g, ''), 10) || 0; }
  function won(n) { return n.toLocaleString('ko-KR') + '원'; }
  function run(f) { try { f(); } catch (e) { if (window.console) console.warn('[knit-shop]', e); } }
  var path = location.pathname;

  /* 가벼운 사진. 아래 파일 이름과 똑같은 사진만 바꾸므로, 관리자에서 새 사진을 올리면 새 사진이 그대로 나온다. */
  var LIGHT = {
    '551be2ebdafe7577c9206920a5b7c950.png': 'p-11.webp', '353bf5be0fa5f6cd0b1d3987dc6522f5.png': 'p-11.webp', 'knit-11.webp': 'p-11.webp',
    'c6492b9c5c9407c6c72ef7dc7326c9d9.png': 'p-26.webp', '9692fb0836c9cfbd73364c2f09cd39b3.png': 'p-26.webp', 'knit-26.webp': 'p-26.webp',
    '7d10fedd6e0630179958dedd3202b4b2.png': 'p-28.webp', '817996540018b9aabdd3a13f52c0a20d.png': 'p-28.webp', 'knit-28.webp': 'p-28.webp',
    'knit-24.webp': 'p-24.webp', 'knit-25.webp': 'p-25.webp', 'knit-38.webp': 'p-38.webp', 'knit-39.webp': 'p-39.webp', 'knit-40.webp': 'p-40.webp',
    'bc3cfd860d129e34f3f0080d7b697b36.png': 'kg-11.webp', 'a600f362adabedd50d0cbe48df481bf3.png': 'kg-26.webp', 'aa86be9a50e90f560c94ffc01516904a.png': 'kg-28.webp',
    '85b61400fde9ac997659d52ff71de387.png': 'store.webp', '11e97e17728f38ac764439f2fe4534e3.png': 'home-drip.webp', '0b1fc2b21291976ad212fb32569aa33c.png': 'hero.webp'
  };
  function lightUrl(u) { var f = String(u || '').split('/').pop().split(/[?'")]/)[0]; return LIGHT.hasOwnProperty(f) ? UP + LIGHT[f] : ''; }
  function lighten(im) {
    ['src', 'data-src', 'ec-data-src', 'data-original'].forEach(function (k) { var v = im.getAttribute(k), n = v && lightUrl(v); if (n) { if (k === 'src') im.removeAttribute('srcset'); im.setAttribute(k, n); } });
    var st = im.getAttribute('style'); if (st && /content:/.test(st) && lightUrl((st.match(/url\(([^)]*)\)/) || [])[1])) im.style.removeProperty('content');
  }
  new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      if (m.type === 'attributes') return m.target.nodeName === 'IMG' && lighten(m.target);
      Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType !== 1) return; if (n.nodeName === 'IMG') lighten(n); else $$('img', n).forEach(lighten); });
    });
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'data-src', 'ec-data-src', 'data-original'] });

  /* 메뉴 */
  function nav() {
    var bar = $('.mk-nav');
    if (!bar) {
      var old = $('header.header');
      if (!old) return;
      bar = el('div', 'mk-nav', '<div class="mk-utility"><div><a href="' + PARTNER + '">Partnership</a><a href="/board/free/list.html?board_no=1">Notice</a></div><div><a href="/category/shop/24/#mk-search">상품 검색</a><a href="/myshop/index.html">마이페이지</a><a href="/order/basket.html">장바구니</a></div></div><div class="mk-mast"><a class="mk-brand" href="/index.html"><img alt="니트커피 홈"></a><nav aria-label="쇼핑 메뉴"><a href="/category/coffee/29/">Coffee Beans</a><a href="/category/easy-coffee/44/">Drip Bags</a><a href="/category/merchandise/30/">Merchandise</a><a href="/about.html">Our Store</a></nav></div>');
      old.parentNode.insertBefore(bar, old);
    }
    var logo = $('.mk-brand img', bar); if (logo) logo.src = LOGO;
    $$('.mk-utility a', bar).forEach(function (a) { if (/wholesale|partner/i.test(a.textContent)) { a.href = PARTNER; a.textContent = 'Partnership'; } });
    var no = productNo(), cur = '';
    if (/^\/about/.test(path)) cur = 'about';
    else if (/\/29\/|\/coffee\//.test(path) || [11, 26, 28].indexOf(no) > -1) cur = 'coffee/29';
    else if (/\/44\//.test(path) || [24, 25, 38, 39].indexOf(no) > -1) cur = 'easy-coffee';
    else if (/\/30\//.test(path) || no === 40) cur = 'merchandise';
    if (cur) $$('.mk-mast nav a', bar).forEach(function (a) { if (a.getAttribute('href').indexOf(cur) > -1) a.setAttribute('aria-current', 'page'); });
    var cart = $('.mk-utility a[href*="/order/basket"]', bar), cnt = $('.EC-Layout-Basket-count');
    if (cart && cnt) {
      var sync = function () { var n = num(cnt.textContent); cart.textContent = '장바구니' + (n ? ' ' + n : ''); };
      sync(); new MutationObserver(sync).observe(cnt, { childList: true, characterData: true, subtree: true });
    }
  }

  /* 하단 */
  function footer() {
    var f = $('footer.footer'), inner = f && $('.footer__inner', f);
    if (!inner) return;
    var n = el('div', 'kc-foot', '<div class="kc-w"><div class="kc-foot__g"><div class="kc-foot__logo"><img src="' + LOGO + '" alt="니트커피" width="118"></div><div><b>고객센터</b><a class="kc-tel" href="tel:01029189270">010-2918-9270</a><p>평일 09:00 – 17:00</p><a href="mailto:knitcoffee00@gmail.com">knitcoffee00@gmail.com</a></div><div><b>안내</b><a href="/board/free/list.html?board_no=1">Notice</a><a href="/board/faq/list.html?board_no=3">FAQ</a><a href="/board/product/list.html?board_no=6">Q&amp;A</a><a href="https://www.instagram.com/knitcoffee_official/">Instagram</a><a href="https://smartstore.naver.com/knitcoffee">Smartstore</a></div><div class="kc-foot__co"><b>니트 커피 (knit coffee)</b><p>대표 이강민</p><p>사업자등록번호 714-21-01743</p><p>통신판매업 2024-서울중구-0555</p><p>서울특별시 중구 소월로2길 30 남산트라팰리스 상가동 107호</p><p>국민은행 098937-04-011092 · 이강민(니트커피)</p></div></div><p class="kc-foot__pol"><a href="/member/agreement.html">이용약관</a><a href="/member/privacy.html"><strong>개인정보처리방침</strong></a><a href="/shopinfo/guide.html">이용안내</a><span>Hosting by 카페24(주)</span></p></div>');
    f.appendChild(n); f.classList.add('kc-done');
  }

  /* 상품 카드 */
  function idFrom(a) { var h = decodeURIComponent((a && a.getAttribute('href')) || ''); var m = h.match(/product_no=(\d+)/) || h.match(/\/product\/[^/]+\/(\d+)\//); return m ? +m[1] : 0; }
  function text(li, now, was) {
    var a = P[li.no], price = won(now) + (a && a.from ? '부터' : '');
    if (was > now) price += '<del>' + won(was) + '</del>';
    return '<b>' + esc(a ? a.n : li.name) + '</b>' + (a ? '<span>' + a.k + ' <i>' + a.s + '</i></span>' : '') + '<span class="kc-p">' + price + '</span><span class="kc-t">' + esc(a ? a.d : li.taste) + '</span>';
  }
  function read(li) {
    var a = $('.thumbnail a[href]', li), im = $('.thumbnail img', li);
    if (!a) return null;
    var q = $('.product_price', li), nm = $('.name', li), sm = $('.summary_desc', li);
    var strip = function (x) { if (!x) return ''; var c = x.cloneNode(true); $$('.displaynone', c).forEach(function (y) { y.remove(); }); return c.textContent.replace(/\s+/g, ' ').trim(); };
    return { no: idFrom(a), href: a.getAttribute('href'), src: im && (im.getAttribute('data-src') || im.getAttribute('src')), name: strip(nm), taste: strip(sm), now: num(li.getAttribute('data-price')) || num(strip(q)), was: num(li.getAttribute('data-custom')), out: !!$('.icon img[alt*="품절"]', li) };
  }
  function list() {
    var ul = $('.mk-list ul.prdList'); if (!ul) return;
    document.body.classList.add('kc-list');
    var wholesale = /\/45\//.test(path);
    var draw = function () {
      $$('li[id^="anchorBoxId_"]', ul).forEach(function (li) {
        if (li.hasAttribute('data-kc')) return;
        var x = read(li), d = $('.description', li); if (!x || !d || !x.now || wholesale) return;
        li.setAttribute('data-kc', x.no);
        li.setAttribute('data-name', P[x.no] ? P[x.no].k : x.name);
        var c = el('a', 'kc-card', text(x, x.now, x.was)); c.href = x.href;
        d.classList.add('kc-old'); li.appendChild(c);
        if (!/sort_method=/.test(location.search) && ORDER.indexOf(x.no) > -1) li.style.order = ORDER.indexOf(x.no); else li.style.order = 99;
      });
    };
    draw(); new MutationObserver(draw).observe(ul, { childList: true });
    var ko = { 'Shop All': '전체', 'Coffee Beans': '원두', 'Drip Bags': '드립백', 'Merchandise': '머천다이즈' };
    $$('.mk-side > a').forEach(function (a) { var t = a.textContent.trim(); if (ko[t]) a.textContent = ko[t]; if (a.getAttribute('href') === path) a.setAttribute('aria-current', 'page'); });
  }
  function home() {
    var items = $$('.mk-items > li'); if (!items.length) return;
    document.body.classList.add('kc-home');
    items.forEach(function (li) {
      var no = +li.getAttribute('data-no'), a = $('.mk-name', li), p = $('.mk-price', li); if (!P[no] || !a || !p) return;
      var now = num(p.textContent); if (!now) return;
      var c = el('a', 'kc-card', text({ no: no }, now, 0)); c.href = a.getAttribute('href');
      li.appendChild(c); li.classList.add('kc-item');
    });
  }

  /* 상품 상세 */
  function productNo() {
    if (!/\/product\//.test(path)) return 0;
    var m = location.search.match(/product_no=(\d+)/) || decodeURIComponent(path).match(/\/product\/[^/]+\/(\d+)(\/|$)/);
    return m ? +m[1] : 0;
  }
  function options() {
    $$('.productOption select').forEach(function (s) {
      var box = el('div', 'kc-opt'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', s.getAttribute('option_title') || '옵션');
      s.parentNode.insertBefore(box, s); s.classList.add('kc-sr'); s.tabIndex = -1; s.setAttribute('aria-hidden', 'true');
      var draw = function () {
        box.textContent = '';
        var real = Array.prototype.filter.call(s.options, function (o) { return o.value !== '*' && o.value !== '**'; });
        if (!real.length) { box.appendChild(el('span', 'kc-wait', '용량을 먼저 골라 주세요')); return; }
        real.forEach(function (o) {
          var b = el('button', s.value === o.value ? 'on' : ''), sold = /품절/.test(o.text);
          b.type = 'button'; b.textContent = o.text.replace(/\s*\([^)]*\)/g, '').replace(/\s*\[품절\]/, '').trim() + (sold ? ' 품절' : '');
          b.title = o.text; b.disabled = o.disabled || sold; b.setAttribute('aria-pressed', s.value === o.value);
          b.onclick = function () {
            if (s.value === o.value) return;
            s.value = o.value;
            if (window.jQuery) window.jQuery(s).trigger('change'); else s.dispatchEvent(new Event('change', { bubbles: true }));
            all();
          };
          box.appendChild(b);
        });
      };
      s.kcDraw = draw; draw();
      new MutationObserver(draw).observe(s, { childList: true });
      if (window.jQuery) window.jQuery(s).on('change.kc', function () { setTimeout(all, 0); });
    });
    function all() { var n = $('.kc-miss'); if (n && $$('.productOption select[required]').every(function (s) { return s.value !== '*' && s.value !== '**'; })) n.parentNode.removeChild(n); $$('.productOption select').forEach(function (s) { if (s.kcDraw) s.kcDraw(); }); }
    // 옵션을 고르지 않고 누르면 별도 창 대신 그 자리에서 알려 준다
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.infoArea .productAction .btnSubmit, .infoArea .productAction .actionCart') || $('.option_products .option_product')) return;
      var miss = $$('.productOption select[required]').filter(function (s) { return s.value === '*' || s.value === '**'; });
      if (!miss.length) return;
      e.preventDefault(); e.stopImmediatePropagation();
      var box = $('.productOption'), n = $('.kc-miss') || el('p', 'kc-miss');
      n.setAttribute('role', 'alert');
      n.textContent = miss.map(function (s) { return s.getAttribute('option_title'); }).join(', ') + ' 옵션을 골라 주세요.';
      box.appendChild(n); box.scrollIntoView({ block: 'center' });
    }, true);
    var t = $('#totalProducts'); if (t) new MutationObserver(function () { rowText(); setTimeout(all, 0); }).observe(t, { childList: true, subtree: true });
  }
  // 고른 상품 줄의 글자만 짧게: '1kg/에스프레소(+₩33,000)' → '1kg · 에스프레소'
  function rowText() {
    $$('#totalProducts .option_product p.product span').forEach(function (s) {
      if (s.children.length) return;
      var o = s.textContent, n = o.replace(/\s*\([^)]*\)/g, '').replace(/\s*\/\s*/g, ' · ').trim(); if (n && n !== o) s.textContent = n;
    });
  }
  function fold(title, count, nodes) {
    nodes = nodes.filter(Boolean); if (!nodes.length) return null;
    var d = el('details', 'kc-fold'), s = el('summary', '', '<span>' + title + (count == null ? '' : '<em>' + count + '</em>') + '</span>');
    d.appendChild(s); var b = el('div', 'kc-fold__b'); nodes.forEach(function (n) { b.appendChild(n); }); d.appendChild(b);
    d.addEventListener('toggle', function () { window.dispatchEvent(new Event('resize')); });
    return d;
  }
  function detail() {
    var info = $('.xans-product-detail .infoArea'), opt = info && $('.opt-content', info); if (!opt) return;
    var no = productNo(), a = P[no], old = $('.headingArea h1', info);
    document.body.classList.add('kc-detail');
    var now = num(($('#span_product_price_text') || {}).textContent), was = num(($('.product_custom_css td', info) || {}).textContent);
    var dl = $('.delivery_price_css td', info), del = dl ? dl.textContent.replace(/\s+/g, ' ').trim() : '';
    del = del.replace(/₩\s*([\d,]+)/g, '$1원').replace(/원\s*\((.*?)\s*구매 시 무료\)/, '원 · $1 무료');
    var sum = $('.summary_desc_css td', info);
    var h = el('div', 'kc-head', '<h1>' + esc(a ? a.n : (old ? old.textContent.trim() : '')) + '</h1><p class="kc-k">' + (a ? a.k + (a.from ? '' : ' ' + a.s) + ' · ' + a.d : esc(sum ? sum.textContent.trim() : '')) + '</p>' + (now ? '<p class="kc-price">' + won(now) + (was > now ? '<del>' + won(was) + '</del>' : '') + '</p>' : '') + '<dl>' + (del ? '<div><dt>배송</dt><dd>' + esc(del) + '</dd></div>' : '') + '</dl>');
    if (now) { opt.insertBefore(h, opt.firstChild); document.body.classList.add('kc-head-on'); }
    // 쿠폰 줄은 카페24 배너에 쿠폰 문구가 있을 때만 보인다
    var tries = 0, tm = setInterval(function () {
      var b = $('.top-banner .top-banner__link'), m = b && b.textContent.match(/가입.*?([\d,]{4,})/);
      if (m) { $('dl', h).appendChild(el('div', '', '<dt>쿠폰</dt><dd>회원가입 시 ' + won(num(m[1])) + '</dd>')); }
      if (m || ++tries > 20) clearInterval(tm);
    }, 300);
    options();
    // 옵션이 없는 상품은 수량 줄의 이름도 같은 이름으로 맞춘다
    if (a && !a.from && old) $$('#totalProducts td, #totalProducts td p').forEach(function (n) { if (!n.children.length && n.textContent.trim() === old.textContent.trim()) n.textContent = a.k + ' ' + a.s; });

    var add = $('.xans-product-additional .additional-inner') || $('.xans-product-additional'); if (!add) return;
    var body = $('#prdDetail', add);
    if (a && a.say && body && a.img.some(function (f) { return body.innerHTML.indexOf(f) > -1; })) {
      var r = a.rows.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd>' + (x[2] ? '<dd class="kc-pct">' + x[2] + '</dd>' : '') + '</div>'; }).join('');
      var t = el('section', 'kc-info', '<h2>' + a.t + '</h2><div><p class="kc-say">' + a.say + '</p><dl class="kc-rows">' + r + '</dl>' + (a.brew ? '<h3>내리는 법 <span>물 총 200ml</span></h3><ol class="kc-brew">' + BREW.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>' : '') + '</div>');
      add.insertBefore(t, body); body.classList.add('kc-hide');
    }
    var folds = $$('#purchase-info > .ec-base-fold', add), rv = $('#prd-review', add), qa = $('#prd-qna', add) || $$('.ec-base-fold', add).filter(function (x) { return /상품문의/.test(x.textContent.slice(0, 200)) && x.id !== 'prd-review'; })[0];
    var c = function (x) { var n = x && $('.board-count', x); return n ? num(n.textContent) : 0; };
    var wrap = el('div', 'kc-folds');
    [rv && fold('리뷰', c(rv), [rv]), qa && fold('상품 문의', c(qa), [qa]), fold('결제와 배송', null, folds.slice(0, 2)), fold('교환과 반품', null, folds.slice(2))].forEach(function (d) { if (d) wrap.appendChild(d); });
    add.appendChild(wrap);
    if (no) others(no, add);
  }
  function others(no, at) {
    if (!window.fetch) return;
    fetch('/category/shop/24/', { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw Error(r.status); return r.text(); }).then(function (t) {
      var doc = new DOMParser().parseFromString(t, 'text/html'), ks = {};
      $$('ul.prdList li[id^="anchorBoxId_"]', doc).map(read).forEach(function (x) { if (x && P[x.no] && x.now && !x.out) ks[x.no] = x; });
      var pick = [11, 26, 28, 24, 25].filter(function (n) { return n !== no && ks[n]; }).slice(0, 4); if (!pick.length) return;
      at.appendChild(el('section', 'kc-more', '<h2>다른 커피</h2><ul>' + pick.map(function (n) { var x = ks[n]; return '<li><a class="kc-card" href="' + esc(x.href) + '"><img loading="lazy" alt="" src="' + esc(lightUrl(x.src) || x.src) + '">' + text(x, x.now, x.was) + '</a></li>'; }).join('') + '</ul>'));
    }).catch(function () {});
  }

  /* 매장 소개 */
  function about() {
    var o = $('#contents .about'); if (!o) return;
    var paras = $('.about__txt--first', o), img = $('.about__img img', o) || $('.about__column--banner img', o); if (!paras || !img) return;
    var ps = paras.innerHTML.replace(/<!--[\s\S]*?-->/g, '').split(/<br\s*\/?>\s*<br\s*\/?>/i).map(function (x) { return x.trim(); }).filter(Boolean);
    var ko = ps.filter(function (x) { return /[가-힣]/.test(x); }), en = ps.filter(function (x) { return !/[가-힣]/.test(x); });
    var box = {}; $$('.about__info-box', o).forEach(function (b) { var t = $('.about__txt--title', b), v = t && t.nextElementSibling; if (v) box[t.textContent.trim()] = v.innerHTML.trim(); });
    var n = el('div', 'kc-about', '<div class="kc-ab"><img alt="니트커피 매장의 에스프레소" src="' + esc(img.getAttribute('src')) + '"><div><h1>Knit Coffee</h1>' + ko.map(function (x) { return '<p>' + x + '</p>'; }).join('') + '<p class="kc-en" lang="en">' + en.join(' ') + '</p></div></div><img class="kc-store" alt="서울역 니트커피의 커피 바" src="' + STORE_PHOTO + '"><div class="kc-st">' + (box['주소'] ? '<div><b>주소</b>' + box['주소'].replace(' (남대문로5가)', '').replace(' 카페 니트커피', '') + '<br><a class="mk-action" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('니트커피 서울 중구 소월로2길 30') + '">지도 보기 &nbsp;→</a></div>' : '') + (box['매장 영업시간'] ? '<div><b>영업시간</b>' + box['매장 영업시간'].replace(/~/g, ' – ') + '</div>' : '') + '<div><b>납품 문의</b><a class="mk-action" href="' + PARTNER + '">Wholesale &nbsp;→</a></div></div>');
    o.parentNode.insertBefore(n, o); document.body.classList.add('kc-about-on');
  }

  /* 장바구니 */
  function cart() {
    if (!/\/order\/basket/.test(path)) return;
    var pk = $('.xans-order-basketpackage'); if (!pk) return;
    document.body.classList.add('kc-cart');
    $$('.ec-base-prdInfo', pk).forEach(function (r) {
      var a = $('.prdName a', r), p = P[idFrom(a) || idFrom($('.thumbnail a', r))]; if (a && p) { a.textContent = p.n; var o = $('.optionStr', r); a.parentNode.insertAdjacentHTML('afterend', '<p class="kc-ko">' + p.k + (o || !p.s ? '' : ' ' + p.s) + '</p>'); }
      $$('.optionStr', r).forEach(function (o) { o.textContent = o.textContent.replace(/^\s*\[옵션:\s*/, '').replace(/\]\s*$/, '').replace(/\s*\/\s*/g, ' · ').replace('(분쇄 없음)', '').replace('(드립)', ''); });
    });
    var tabs = $$('.xans-order-tabinfo .menu a', pk); if (tabs.some(function (t) { return /해외/.test(t.textContent) && num(t.textContent) > 0; })) document.body.classList.add('kc-abroad');
    var sum = num(($('.total_product_price_display_front', pk) || {}).textContent), ship = num(($('.total_delv_price_front', pk) || {}).textContent), all = $('.cart-total .sticky', pk);
    $$('.cart-total a, .cart-total button', pk).forEach(function (b) { if (/전체상품주문/.test(b.textContent)) { b.textContent = '주문하기'; b.classList.add('kc-order'); } if (/선택상품주문/.test(b.textContent)) b.classList.add('kc-sel'); });
    if (all && ship && sum && sum < FREE_SHIPPING) (function (k, o) { if (o) o.parentNode.insertBefore(k, o.nextSibling); else all.appendChild(k); })(el('p', 'kc-free', won(FREE_SHIPPING - sum) + '을 더 담으면 무료로 배송합니다.'), $('.kc-order', pk));
    var off = $('#total_benefit_price_title_area', pk); if (off && !num((off.querySelector('.data') || off).textContent)) off.classList.add('kc-zero');
    var e = $('.xans-order-empty', pk); if (e && !$('.ec-base-prdInfo', pk)) e.insertAdjacentHTML('afterend', '<p class="kc-go"><a class="mk-action" href="/category/shop/24/">상품 보러 가기 &nbsp;→</a></p>');
  }

  /* 담은 뒤 옆에서 나오는 창 */
  function layer() {
    var fix = function () {
      var c = $('#cart-layer'); if (!c || c.hasAttribute('data-kc')) return; c.setAttribute('data-kc', '');
      var h = $('.header h2', c); if (h) h.textContent = '장바구니에 담았습니다';
      $$('.prdList .item', c).forEach(function (li) {
        var a = $('.name a', li), p = a && P[idFrom(a) || idFrom($('.thumbnail a', li))]; if (!p) return;
        a.textContent = p.n; var o = $('.option', li), v = o && o.textContent.replace(/^\s*\[?\s*(옵션\s*:)?/, '').replace(/\]\s*$/, '').replace(/\s*\([^)]*\)/g, '').replace(/\s*\/\s*/g, ' · ').trim();
        if (o) { o.textContent = p.k + (v ? ' · ' + v : p.from ? '' : ' ' + p.s); }
      });
      if ($$('.ec-base-paginate li', c).length < 2) c.classList.add('kc-one');
      $$('.ec-base-button a', c).forEach(function (a) { var s = a.textContent.trim(); if (s === '장바구니 이동') a.textContent = '장바구니 보기'; });
    };
    fix(); new MutationObserver(fix).observe(document.body, { childList: true, subtree: true });
  }

  /* 상품 검색 */
  function search() {
    if (!/\/product\/search/.test(path)) return;
    document.body.classList.add('kc-search');
    $$('.xans-search-result ul.prdList > li').forEach(function (li) {
      var x = read(li), d = $('.description', li); if (!x || !d || !x.now) return;
      var c = el('a', 'kc-card', text(x, x.now, x.was)); c.href = x.href; d.classList.add('kc-old'); li.appendChild(c);
      if (!P[x.no]) li.style.order = 1;
    });
    var o = $('#order_by option[value=""]'); if (o) o.textContent = '정렬';
  }

  /* 게시판(공지, FAQ, 문의) */
  function board() {
    if (!/^\/board\//.test(path)) return;
    document.body.classList.add('kc-board');
    var cate = $$('.faq-category__item').map(function (x) { return x.getAttribute('href'); }).filter(function (x, i, r) { return r.indexOf(x) === i; }); if (cate.length === 1) document.body.classList.add('kc-onecate');
    $$('.faq__category').forEach(function (x) { if (!x.textContent.trim()) x.classList.add('kc-hide'); });
  }

  /* 교환·반품 안내. 카페24 관리자에서 주소를 직접 적으면 그 글을 그대로 둔다. */
  function returns() {
    var seen = [];
    $$('strong').forEach(function (t) {
      var b = t.parentElement;
      if (t.textContent.trim() !== '교환 및 반품 주소' || seen.indexOf(b) >= 0) return;
      seen.push(b);
      b.innerHTML = b.innerHTML
        .replace(/(교환 및 반품 주소\s*<\/strong>)(?:\s|&nbsp;|<br\s*\/?>)*-(?:\s|&nbsp;|<br\s*\/?>)*(?=<strong>)/, '$1<br>' + RETURN_TO + '<br><br>')
        .replace(/※(?:\s|&nbsp;)*고객님의 마음이 바뀌어[\s\S]*?\(색상 교환[^)]*\)/, RETURN_COST);
    });
  }

  function start() { [returns, nav, footer, home, list, detail, about, cart, layer, search, board].forEach(run); root.classList.add('kc-ready'); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
