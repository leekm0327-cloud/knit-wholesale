/* 쇼핑몰 새 디자인 미리보기. 주소 뒤에 ?knit=preview 를 붙여 연 사람에게만 새 디자인을 보여 준다. ?knit=off 로 끈다. */
(function () {
  'use strict';
  try {
    var q = (location.search.match(/[?&]knit=(preview|off)/) || [])[1];
    if (q === 'preview') sessionStorage.setItem('knitPreview', '1');
    if (q === 'off') sessionStorage.removeItem('knitPreview');
    if (sessionStorage.getItem('knitPreview') !== '1') return;
    var me = document.currentScript.src, base = me.replace(/preview\.js.*$/, ''), v = me.split('?')[1] || '';
    document.write('<link rel="stylesheet" href="' + base + 'knit-shop.css?' + v + '"><script src="' + base + 'knit-shop.js?' + v + '"><\/script>');
  } catch (e) { /* 저장 공간을 쓸 수 없으면 지금 디자인을 그대로 보여 준다 */ }
})();
