/* 니트커피 쇼핑몰 화면 통일. 주문·결제 기능은 카페24 것을 그대로 쓰고 보이는 모양만 바꾼다.
   Wholesale 관리자의 '쇼핑몰 정비'에서 켜고 끈다. 끄면 바로 예전 화면으로 돌아간다. */
(function () {
  'use strict';
  if (window.self !== window.top) { // '빠른 담기' 창 안에서는 버튼 색만 맞춘다
    var fs = document.createElement('style'); fs.textContent = 'html #actionCart#actionCart{background:#24523e!important;border-radius:0!important}'; (document.head || document.documentElement).appendChild(fs);
    return;
  }
  if (window.knitShop) return; window.knitShop = 1; // 카페24가 담기 창을 띄우며 이 파일을 다시 부르는 때가 있다
  var root = document.documentElement;
  root.classList.add('kc', 'kf'); if (!/^\/(index\.html)?$/.test(location.pathname)) root.classList.add('kf-in');
  // 홈에 숨어 있는 테마 광고 그림(4.9MB)은 받지 않는다
  if (window.MutationObserver) { var gif = new MutationObserver(function (ms) { ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) { if (n.nodeName === 'IMG' && /moa-studio\.com/.test(n.src)) n.removeAttribute('src'); }); }); }); gif.observe(root, { childList: true, subtree: true }); addEventListener('load', function () { gif.disconnect(); }); }

  var PARTNER = 'https://partner.knitcoffee.co.kr/';
  var FREE_SHIPPING = 40000; // 무료 배송 기준 금액이 바뀌면 여기도 고친다
  var UP = document.currentScript.src.replace(/(forest\/)?knit-shop\.js.*$/, ''); // 예전 사진은 여기, 새 사진은 forest 폴더에 있다
  var SHIP = '평일 오전 주문 당일 출고';
  var PIC = UP + 'v9/'; // 사진을 바꾸면 새 폴더에 넣는다. 예전 화면이 남아 있는 손님에게도 짝이 맞는 사진이 보인다
  var LOGO = "<svg role=\"img\" aria-label=\"Knit Coffee\" xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"283.465pt\" height=\"215.433pt\" viewBox=\"0 0 283.465 215.433\"> <defs> <clipPath id=\"kf-0\"> <path clip-rule=\"nonzero\" d=\"M 44 156 L 104 156 L 104 214.867188 L 44 214.867188 Z M 44 156 \"/> </clipPath> <clipPath id=\"kf-1\"> <path clip-rule=\"nonzero\" d=\"M 0.105469 0 L 87 0 L 87 147 L 0.105469 147 Z M 0.105469 0 \"/> </clipPath> <clipPath id=\"kf-2\"> <path clip-rule=\"nonzero\" d=\"M 230 22 L 282.824219 22 L 282.824219 148 L 230 148 Z M 230 22 \"/> </clipPath> </defs> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 5.363281 200.144531 C 2.871094 195.855469 1.628906 190.902344 1.628906 185.277344 C 1.628906 179.761719 2.859375 174.914062 5.324219 170.734375 C 7.785156 166.554688 11.230469 163.289062 15.648438 160.929688 C 20.066406 158.574219 25.140625 157.394531 30.875 157.394531 C 32.269531 157.394531 33.445312 157.449219 34.410156 157.554688 C 35.375 157.664062 36.203125 157.71875 36.902344 157.71875 C 37.648438 157.71875 38.429688 157.585938 39.230469 157.316406 L 39.230469 168.644531 L 38.589844 168.644531 C 38.214844 168.214844 37.691406 167.816406 37.023438 167.441406 C 36.351562 167.066406 35.667969 166.769531 34.972656 166.554688 C 34.117188 166.289062 33.246094 166.074219 32.359375 165.914062 C 31.480469 165.75 30.472656 165.671875 29.347656 165.671875 C 25.816406 165.671875 22.625 166.542969 19.785156 168.28125 C 16.945312 170.023438 14.683594 172.378906 12.996094 175.351562 C 11.308594 178.324219 10.464844 181.636719 10.464844 185.277344 C 10.464844 189.1875 11.324219 192.667969 13.039062 195.722656 C 14.75 198.777344 17.121094 201.175781 20.148438 202.914062 C 23.175781 204.65625 26.617188 205.527344 30.472656 205.527344 C 32.507812 205.527344 34.277344 205.203125 35.773438 204.5625 C 37.167969 204.027344 38.292969 203.195312 39.152344 202.070312 L 39.714844 202.070312 L 39.714844 212.679688 C 37.464844 213.425781 34.542969 213.804688 30.953125 213.804688 C 25.222656 213.804688 20.148438 212.597656 15.726562 210.1875 C 11.308594 207.777344 7.855469 204.429688 5.363281 200.144531 \"/> <g clip-path=\"url(#kf-0)\"> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 92.386719 196.488281 C 94.125 193.351562 94.996094 189.726562 94.996094 185.597656 C 94.996094 181.472656 94.125 177.84375 92.386719 174.710938 C 90.644531 171.578125 88.230469 169.128906 85.152344 167.359375 C 82.070312 165.59375 78.496094 164.707031 74.425781 164.707031 C 70.355469 164.707031 66.765625 165.59375 63.660156 167.359375 C 60.550781 169.128906 58.125 171.578125 56.386719 174.710938 C 54.644531 177.84375 53.773438 181.472656 53.773438 185.597656 C 53.773438 189.726562 54.644531 193.351562 56.386719 196.488281 C 58.125 199.621094 60.550781 202.070312 63.660156 203.839844 C 66.765625 205.605469 70.355469 206.492188 74.425781 206.492188 C 78.496094 206.492188 82.070312 205.605469 85.152344 203.839844 C 88.230469 202.070312 90.644531 199.621094 92.386719 196.488281 M 48.710938 200.707031 C 46.195312 196.3125 44.9375 191.277344 44.9375 185.597656 C 44.9375 179.867188 46.195312 174.820312 48.710938 170.453125 C 51.230469 166.089844 54.699219 162.671875 59.117188 160.207031 C 63.535156 157.746094 68.640625 156.511719 74.425781 156.511719 C 80.210938 156.511719 85.3125 157.746094 89.730469 160.207031 C 94.152344 162.671875 97.605469 166.089844 100.097656 170.453125 C 102.589844 174.820312 103.835938 179.867188 103.835938 185.597656 C 103.835938 191.277344 102.589844 196.3125 100.097656 200.707031 C 97.605469 205.097656 94.152344 208.527344 89.730469 210.992188 C 85.3125 213.453125 80.210938 214.6875 74.425781 214.6875 C 68.640625 214.6875 63.535156 213.453125 59.117188 210.992188 C 54.699219 208.527344 51.230469 205.097656 48.710938 200.707031 \"/> </g> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 113.640625 166.554688 C 113.640625 164.304688 113.398438 162.539062 112.914062 161.25 C 112.433594 159.96875 111.761719 159.054688 110.90625 158.519531 L 110.90625 157.878906 L 137.503906 157.878906 C 138.574219 157.878906 139.644531 157.824219 140.714844 157.71875 C 141.789062 157.609375 142.75 157.449219 143.609375 157.234375 L 143.609375 168.886719 L 142.964844 168.886719 C 142.429688 167.871094 141.519531 167.105469 140.234375 166.597656 C 138.949219 166.089844 137.207031 165.832031 135.011719 165.832031 L 122.234375 165.832031 L 122.234375 185.921875 L 139.914062 185.921875 C 141.789062 185.921875 143.179688 185.734375 144.089844 185.359375 C 145 184.984375 145.699219 184.527344 146.179688 183.992188 L 146.824219 183.992188 L 146.824219 195.804688 L 146.179688 195.804688 C 145.699219 195.214844 145 194.746094 144.089844 194.398438 C 143.179688 194.050781 141.789062 193.875 139.914062 193.875 L 122.234375 193.875 L 122.234375 204.882812 C 122.234375 207.132812 122.476562 208.859375 122.960938 210.066406 C 123.441406 211.273438 124.164062 212.140625 125.128906 212.679688 L 125.128906 213.320312 L 111.148438 213.320312 L 111.148438 212.679688 C 111.949219 212.089844 112.566406 211.179688 112.996094 209.945312 C 113.421875 208.714844 113.640625 207.027344 113.640625 204.882812 Z M 113.640625 166.554688 \"/> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 156.066406 166.554688 C 156.066406 164.304688 155.824219 162.539062 155.339844 161.25 C 154.859375 159.96875 154.1875 159.054688 153.332031 158.519531 L 153.332031 157.878906 L 179.929688 157.878906 C 181 157.878906 182.070312 157.824219 183.144531 157.71875 C 184.214844 157.609375 185.175781 157.449219 186.035156 157.234375 L 186.035156 168.886719 L 185.394531 168.886719 C 184.855469 167.871094 183.945312 167.105469 182.660156 166.597656 C 181.375 166.089844 179.632812 165.832031 177.4375 165.832031 L 164.664062 165.832031 L 164.664062 185.921875 L 182.339844 185.921875 C 184.214844 185.921875 185.605469 185.734375 186.515625 185.359375 C 187.425781 184.984375 188.125 184.527344 188.605469 183.992188 L 189.25 183.992188 L 189.25 195.804688 L 188.605469 195.804688 C 188.125 195.214844 187.425781 194.746094 186.515625 194.398438 C 185.605469 194.050781 184.214844 193.875 182.339844 193.875 L 164.664062 193.875 L 164.664062 204.882812 C 164.664062 207.132812 164.902344 208.859375 165.386719 210.066406 C 165.867188 211.273438 166.589844 212.140625 167.554688 212.679688 L 167.554688 213.320312 L 153.574219 213.320312 L 153.574219 212.679688 C 154.375 212.089844 154.992188 211.179688 155.421875 209.945312 C 155.847656 208.714844 156.066406 207.027344 156.066406 204.882812 Z M 156.066406 166.554688 \"/> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 198.488281 166.554688 C 198.488281 164.304688 198.246094 162.539062 197.765625 161.25 C 197.28125 159.96875 196.613281 159.054688 195.753906 158.519531 L 195.753906 157.878906 L 221.707031 157.878906 C 222.78125 157.878906 223.863281 157.824219 224.964844 157.71875 C 226.0625 157.609375 227.039062 157.449219 227.894531 157.234375 L 227.894531 168.886719 L 227.253906 168.886719 C 226.71875 167.871094 225.792969 167.105469 224.480469 166.597656 C 223.167969 166.089844 221.414062 165.832031 219.21875 165.832031 L 207.085938 165.832031 L 207.085938 185.921875 L 224.121094 185.921875 C 225.996094 185.921875 227.402344 185.734375 228.335938 185.359375 C 229.277344 184.984375 229.984375 184.527344 230.46875 183.992188 L 231.03125 183.992188 L 231.03125 195.804688 L 230.46875 195.804688 C 229.984375 195.214844 229.277344 194.746094 228.335938 194.398438 C 227.402344 194.050781 225.996094 193.875 224.121094 193.875 L 207.085938 193.875 L 207.085938 205.367188 L 227.171875 205.367188 C 229.371094 205.367188 231.109375 205.109375 232.394531 204.601562 C 233.683594 204.09375 234.589844 203.328125 235.128906 202.3125 L 235.773438 202.3125 L 235.773438 213.960938 C 234.914062 213.695312 233.933594 213.523438 232.839844 213.441406 C 231.738281 213.359375 230.652344 213.320312 229.582031 213.320312 L 195.753906 213.320312 L 195.753906 212.679688 C 196.613281 212.089844 197.28125 211.164062 197.765625 209.90625 C 198.246094 208.648438 198.488281 206.890625 198.488281 204.644531 Z M 198.488281 166.554688 \"/> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 244.371094 166.554688 C 244.371094 164.304688 244.128906 162.539062 243.648438 161.25 C 243.164062 159.96875 242.492188 159.054688 241.636719 158.519531 L 241.636719 157.878906 L 267.589844 157.878906 C 268.664062 157.878906 269.746094 157.824219 270.84375 157.71875 C 271.945312 157.609375 272.921875 157.449219 273.777344 157.234375 L 273.777344 168.886719 L 273.136719 168.886719 C 272.601562 167.871094 271.675781 167.105469 270.363281 166.597656 C 269.050781 166.089844 267.296875 165.832031 265.101562 165.832031 L 252.96875 165.832031 L 252.96875 185.921875 L 270.003906 185.921875 C 271.875 185.921875 273.285156 185.734375 274.21875 185.359375 C 275.15625 184.984375 275.867188 184.527344 276.351562 183.992188 L 276.914062 183.992188 L 276.914062 195.804688 L 276.351562 195.804688 C 275.867188 195.214844 275.15625 194.746094 274.21875 194.398438 C 273.285156 194.050781 271.875 193.875 270.003906 193.875 L 252.96875 193.875 L 252.96875 205.367188 L 273.054688 205.367188 C 275.25 205.367188 276.992188 205.109375 278.277344 204.601562 C 279.5625 204.09375 280.472656 203.328125 281.011719 202.3125 L 281.652344 202.3125 L 281.652344 213.960938 C 280.796875 213.695312 279.816406 213.523438 278.722656 213.441406 C 277.621094 213.359375 276.535156 213.320312 275.464844 213.320312 L 241.636719 213.320312 L 241.636719 212.679688 C 242.492188 212.089844 243.164062 211.164062 243.648438 209.90625 C 244.128906 208.648438 244.371094 206.890625 244.371094 204.644531 Z M 244.371094 166.554688 \"/> <g clip-path=\"url(#kf-1)\"> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 6.605469 15.414062 C 6.605469 11.351562 6.027344 8.273438 4.878906 6.171875 C 3.726562 4.074219 2.136719 2.550781 0.105469 1.601562 L 0.105469 0.179688 L 19.199219 0.179688 L 19.199219 96.65625 L 56.976562 62.332031 C 60.226562 59.21875 60.496094 56.714844 57.789062 54.816406 L 57.789062 53.597656 L 84.597656 53.597656 L 84.597656 54.816406 C 83.242188 55.359375 81.855469 56.105469 80.433594 57.050781 C 79.011719 58 77.289062 59.355469 75.253906 61.113281 L 51.695312 82.4375 L 78.910156 136.261719 C 81.210938 140.730469 83.714844 143.710938 86.425781 145.199219 L 86.425781 146.417969 L 62.660156 146.417969 L 62.660156 145.199219 C 66.453125 143.441406 67.265625 140.394531 65.101562 136.058594 L 42.351562 90.96875 L 19.199219 111.6875 L 19.199219 132.199219 C 19.199219 136.398438 19.636719 139.34375 20.519531 141.035156 C 21.398438 142.730469 22.78125 144.117188 24.683594 145.199219 L 24.683594 146.417969 L 1.324219 146.417969 L 1.324219 145.199219 C 3.21875 144.117188 4.574219 142.730469 5.386719 141.035156 C 6.199219 139.34375 6.605469 136.398438 6.605469 132.199219 Z M 6.605469 15.414062 \"/> </g> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 102.675781 68.832031 C 102.675781 64.769531 102.09375 61.691406 100.949219 59.589844 C 99.796875 57.492188 98.207031 55.96875 96.171875 55.019531 L 96.171875 53.597656 L 114.65625 53.597656 L 114.65625 64.363281 C 117.5 60.300781 121.425781 57.019531 126.4375 54.511719 C 131.445312 52.007812 136.726562 50.757812 142.28125 50.757812 C 151.484375 50.757812 158.695312 53.597656 163.910156 59.285156 C 169.121094 64.972656 171.730469 72.757812 171.730469 82.644531 L 171.730469 132.199219 C 171.730469 136.398438 172.167969 139.34375 173.050781 141.035156 C 173.929688 142.730469 175.316406 144.117188 177.214844 145.199219 L 177.214844 146.417969 L 153.855469 146.417969 L 153.855469 145.199219 C 155.753906 144.117188 157.109375 142.730469 157.917969 141.035156 C 158.730469 139.34375 159.136719 136.398438 159.136719 132.199219 L 159.136719 84.878906 C 159.136719 77.972656 157.375 72.523438 153.855469 68.527344 C 150.335938 64.535156 145.394531 62.535156 139.03125 62.535156 C 134.289062 62.535156 129.753906 63.722656 125.421875 66.089844 C 121.085938 68.460938 117.703125 71.675781 115.265625 75.738281 L 115.265625 132.199219 C 115.265625 136.398438 115.703125 139.34375 116.585938 141.035156 C 117.464844 142.730469 118.851562 144.117188 120.753906 145.199219 L 120.753906 146.417969 L 97.394531 146.417969 L 97.394531 145.199219 C 99.289062 144.117188 100.640625 142.730469 101.457031 141.035156 C 102.269531 139.34375 102.675781 136.398438 102.675781 132.199219 Z M 102.675781 68.832031 \"/> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 197.925781 24.757812 C 196.03125 22.859375 195.085938 20.5625 195.085938 17.851562 C 195.085938 15.007812 196.03125 12.671875 197.925781 10.84375 C 199.824219 9.015625 202.195312 8.101562 205.039062 8.101562 C 207.878906 8.101562 210.246094 9.015625 212.144531 10.84375 C 214.039062 12.671875 214.988281 15.007812 214.988281 17.851562 C 214.988281 20.5625 214.039062 22.859375 212.144531 24.757812 C 210.246094 26.65625 207.878906 27.601562 205.039062 27.601562 C 202.195312 27.601562 199.824219 26.65625 197.925781 24.757812 M 212.144531 132.199219 C 212.144531 136.398438 212.582031 139.34375 213.464844 141.035156 C 214.34375 142.730469 215.730469 144.117188 217.628906 145.199219 L 217.628906 146.417969 L 194.273438 146.417969 L 194.273438 145.199219 C 196.167969 144.117188 197.519531 142.730469 198.335938 141.035156 C 199.148438 139.34375 199.554688 136.398438 199.554688 132.199219 L 199.554688 68.828125 C 199.554688 64.769531 198.972656 61.691406 197.828125 59.589844 C 196.671875 57.492188 195.085938 55.96875 193.054688 55.019531 L 193.054688 53.597656 L 212.144531 53.597656 Z M 212.144531 132.199219 \"/> <g clip-path=\"url(#kf-2)\"> <path fill-rule=\"nonzero\" fill=\"currentColor\" fill-opacity=\"1\" d=\"M 246.46875 64.363281 L 230.015625 64.363281 L 230.015625 53.597656 L 246.46875 53.597656 L 246.46875 39.382812 C 246.46875 36.808594 246.09375 35.015625 245.351562 34 C 244.605469 32.984375 243.492188 32.273438 242 31.867188 L 242 30.644531 L 258.25 22.929688 L 259.0625 22.929688 L 259.0625 53.597656 L 279.574219 53.597656 L 279.574219 64.363281 L 259.0625 64.363281 L 259.0625 115.75 C 259.0625 122.789062 260.246094 127.832031 262.617188 130.878906 C 264.984375 133.929688 268.269531 135.449219 272.46875 135.449219 C 276.53125 135.449219 279.640625 133.621094 281.808594 129.964844 L 282.824219 129.964844 L 282.824219 146.011719 C 282.28125 146.148438 281.0625 146.449219 279.167969 146.925781 C 277.273438 147.398438 274.972656 147.636719 272.261719 147.636719 C 263.460938 147.636719 256.960938 145.03125 252.765625 139.816406 C 248.566406 134.605469 246.46875 126.851562 246.46875 116.5625 Z M 246.46875 64.363281 \"/> </g> </svg>";
  ['https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@300..500&display=swap', 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'].forEach(function (u) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = u; document.head.appendChild(l); });
  var RETURN_TO = '서울특별시 중구 소월로2길 30, 남산트라팰리스 상가동 107호 니트커피<br>연락처: 010-8412-0613 (평일 09:00–17:00)<br>보내시기 전에 고객센터로 먼저 연락해 주세요. 접수 후 반송 방법을 안내해 드립니다.';
  var RETURN_COST = '※ 단순 변심으로 교환이나 반품을 하실 경우 반송 비용은 고객님께서 부담하셔야 합니다. 상품이 잘못 배송되었거나 상품에 문제가 있는 경우에는 니트커피가 부담합니다.';
  var COTTON = [['로스팅', 'Medium Dark'], ['브라질', 'Cerrado Fine Cup, Natural', '40%'], ['콜롬비아', 'Huila Palermo, Washed', '30%'], ['과테말라', 'Blue Ayarza, Natural', '30%']];
  var SILK = [['로스팅', 'Medium Light'], ['에티오피아', 'Nigusse Gemeda, Natural', '85%'], ['에티오피아', 'Bombe, Washed', '15%']];
  var BREW = ['드립백 위쪽을 점선을 따라 뜯고 양쪽 걸이를 펼쳐 컵에 걸어 주세요.', '91–94°C의 물 40ml로 커피를 골고루 적신 뒤 30초간 기다려 주세요.', '남은 물 160ml를 나누어 붓고 물이 다 빠지면 드립백을 빼 주세요.'];
  // 상품 번호별 표시 이름과 설명. 가격은 항상 카페24 값을 쓴다.
  // img: 글로 바꿔 보여 줄 설명 그림(PC용, 휴대폰용). 관리자에서 그림을 바꾸면 새 그림이 그대로 나온다.
  var P = {
    11: { n: 'Cotton Blend', k: '코튼 블렌드', s: '', d: '견과류의 고소함, 훌륭한 밸런스', from: 1, pics: ['p-11', 'z-11', 's-11', 'f-esp'], kg: 'kg-11', img: ['knit-cotton-v8.png', '84e49d35f9195737dab1f665ace32e3e'], rows: COTTON },
    26: { n: 'Silk Blend', k: '실크 블렌드', s: '', d: '열대과일, 과즙의 단맛', from: 1, pics: ['p-26', 'z-26', 's-26', 'f-drip'], kg: 'kg-26', img: ['own-silk-200g.png', 'dde4886c295a3f9fdd001764cd05d1a2'], rows: SILK },
    28: { n: 'Decaf', k: '디카페인', s: '', d: '비스킷, 캐러멜, 흑설탕', from: 1, pics: ['p-28', 'z-28', 's-28', 'f-latte'], kg: 'kg-28', img: ['own-decaf-200g.png', 'bd8328bee81e07069d245400d8ffa962'], rows: [['로스팅', 'Medium Dark'], ['콜롬비아', '타블론 데 고메스'], ['고도', '1,800–2,100 m'], ['품종', '핑크 버번'], ['가공', '워시드, 워터 EA']] },
    24: { n: 'Cotton Drip Bag', k: '코튼 드립백', s: '6개입', d: '견과류의 고소함, 훌륭한 밸런스', pics: ['p-24', 'z-24', 's-24', 'f-drip'], img: ['cotton-drip-6-full.png', '298aa25014252013516ab3a1bee49999'], rows: COTTON, brew: 1 },
    38: { n: 'Cotton Drip Bag', k: '코튼 드립백', s: '10개입', d: '견과류의 고소함, 훌륭한 밸런스', pics: ['p-38', 'z-24', 's-24', 'f-drip'], img: ['cotton-drip-10-full.png', 'a525be544ed809d9fdbd5c83c167b12a'], rows: COTTON, brew: 1 },
    25: { n: 'Silk Drip Bag', k: '실크 드립백', s: '6개입', d: '열대과일, 과즙의 단맛', pics: ['p-25', 'z-25', 's-25', 'f-drip'], img: ['silk-drip-6-full.png', 'febe77825e0e1bc9fe56fa0ce892b7b0'], rows: SILK, brew: 1 },
    39: { n: 'Silk Drip Bag', k: '실크 드립백', s: '10개입', d: '열대과일, 과즙의 단맛', pics: ['p-39', 'z-25', 's-25', 'f-drip'], img: ['silk-drip-10-full.png', 'e5eac64a574a2a2c0707fa55275443bf'], rows: SILK, brew: 1 },
    40: { n: 'Market Bag', k: '마켓백', s: '', d: '튼튼한 캔버스', pics: ['p-40', 'f-bag'], white: 1 }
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

  /* 영업시간은 여기 한 곳에서만 고친다: 요일, 시간, 라스트오더 */
  var HOURS = [['주중', '07:00–20:30', '20:00'], ['토요일', '09:00–20:30', '20:00'], ['일요일', '09:00–18:00', '17:30']];
  function hours(lo) { return HOURS.map(function (h) { return h[0] + ' ' + h[1] + (lo ? ' (LO ' + h[2] + ')' : ''); }).join('<br>'); }
  /* 메뉴 */
  var GROUPS = [['Coffee', '/category/coffee/29/', [11, 26, 28]], ['Drip Bags', '/category/easy-coffee/44/', [24, 25, 38, 39]], ['Merchandise', '/category/merchandise/30/', [40]]];
  function link(no) { return '/product/detail.html?product_no=' + no; }
  function pic(name, alt, cls) { return '<img src="' + PIC + name + '.webp" alt="' + esc(alt || '') + '"' + (cls ? ' class="' + cls + '"' : '') + ' loading="lazy">'; }
  function nav() {
    $$('.mk-nav').forEach(function (x) { x.remove(); });
    if (!$('header.header') && !$('#contents')) return; // 로그인처럼 카페24가 따로 만든 화면
    var no = productNo(), inn = !!$('a[href*="/Member/logout"]'), store = /^\/about/.test(path);
    var on = function (g) { return path.indexOf(g[1]) === 0 || g[2].indexOf(no) > -1; };
    var a = function (href, t, cur) { return '<a href="' + href + '"' + (cur ? ' aria-current="page"' : '') + '>' + t + '</a>'; };
    var bar = el('header', 'mk-nav', '<nav class="kf-nav" aria-label="쇼핑 메뉴">' + GROUPS.map(function (g) {
      return '<span class="kf-dp">' + a(g[1], g[0], on(g)) + '<span class="kf-dd">' + g[2].map(function (n) { return '<a href="' + link(n) + '">' + pic(P[n].pics[0]) + '<b>' + P[n].n + '</b><span>' + (P[n].s || P[n].d) + '</span></a>'; }).join('') + '</span></span>';
    }).join('') + a('/about.html', 'Store', store) + '</nav><a class="mk-brand" href="/index.html" aria-label="니트커피 홈">' + LOGO + '</a><div class="mk-utility"><a class="kf-w" href="' + PARTNER + '">Partnership</a><button type="button" class="kf-w" data-kf="search">검색</button><a class="kf-w" href="' + (inn ? '/myshop/index.html">마이페이지' : '/member/login.html">로그인</a><a class="kf-w" href="' + orders() + '">주문조회') + '</a><a href="/order/basket.html" class="kf-cart">장바구니</a><button type="button" class="kf-m" data-kf="menu">메뉴</button></div>');
    document.body.insertBefore(bar, document.body.firstChild);
    var cart = $('.kf-cart', bar), cnt = $('.EC-Layout-Basket-count, .EC-Layout_Basket-count');
    if (cnt) {
      var sync = function () { var n = num(cnt.textContent); cart.textContent = '장바구니' + (n ? ' ' + n : ''); };
      sync(); new MutationObserver(sync).observe(cnt, { childList: true, characterData: true, subtree: true });
    }
    var fix = function () { bar.classList.toggle('on', window.scrollY > 8); }; fix(); addEventListener('scroll', fix, { passive: true });
    var sheet = {
      menu: function () { return '<div class="kf-menu">' + GROUPS.map(function (g) { return a(g[1], g[0], on(g)); }).join('') + a('/about.html', 'Store', store) + '<hr>' + a(PARTNER, 'Partnership') + '<button type="button" data-kf="search">검색</button>' + (inn ? a('/myshop/index.html', '마이페이지') : a('/member/login.html', '로그인') + a(orders(), '주문조회')) + a('/board/faq/list.html?board_no=3', 'FAQ') + '</div>'; },
      search: function () { return '<form action="/product/search.html" method="get" role="search"><input type="search" name="keyword" aria-label="상품 검색" placeholder="상품 검색" autocomplete="off" required><button>검색</button></form><ul>' + ORDER.map(function (n) { return '<li><a href="' + link(n) + '" data-find="' + [P[n].n, P[n].k, P[n].d, P[n].s].concat.apply([P[n].n, P[n].k, P[n].d, P[n].s], P[n].rows || []).join(' ').toLowerCase() + '">' + pic('c-p-' + n) + '<b>' + P[n].n + '</b><span>' + P[n].s + '</span></a></li>'; }).join('') + '</ul>'; }
    };
    var dlg, from;
    var open = function (k, b) {
      if (!window.HTMLDialogElement) { location.href = k === 'search' ? '/product/search.html' : '/category/shop/24/'; return; }
      if (dlg) dlg.close(); else { from = b; }
      dlg = el('dialog', 'kf-sheet kf-' + k, '<button type="button" class="kf-x">닫기</button>' + sheet[k]()); dlg.setAttribute('aria-label', k === 'menu' ? '메뉴' : '검색'); document.body.appendChild(dlg);
      var me = dlg; me.addEventListener('close', function () { me.remove(); if (dlg === me) { dlg = null; if (from) from.focus({ preventScroll: true }); } });
      me.addEventListener('click', function (e) { if (e.target === me || e.target.closest('.kf-x')) me.close(); });
      me.showModal(); var q = $('input', me);
      if (q) { q.focus(); q.addEventListener('input', function () { var w = q.value.trim().toLowerCase(); $$('[data-find]', me).forEach(function (x) { x.parentNode.hidden = w && x.getAttribute('data-find').indexOf(w) < 0; }); }); }
    };
    document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-kf]'); if (b) open(b.getAttribute('data-kf'), b); });
  }

  // 비회원은 로그인 화면을 거치지 않고 바로 조회 칸으로 간다
  function orders() { return $('a[href*="/Member/logout"]') ? '/myshop/order/list.html' : '/protected/member_passport_order.html?noMemberOrder=T&returnUrl=%2Fmyshop%2Forder%2Flist.html'; }

  /* 하단 */
  function footer() {
    var f = $('footer.footer'), inner = f && $('.footer__inner', f);
    if (!inner) return;
    f.appendChild(el('div', 'kc-foot', '<div class="kf-logo">' + LOGO + '</div><div><p>서울 중구 소월로2길 30</p><p>' + hours() + '</p></div><div class="kf-l"><a href="' + orders() + '">주문조회</a><a href="/about.html">Store</a><a href="/board/free/list.html?board_no=1">Notice</a><a href="/board/faq/list.html?board_no=3">FAQ</a><a href="/board/product/list.html?board_no=6">Q&amp;A</a><a href="' + PARTNER + '">Partnership</a><a href="https://www.instagram.com/knitcoffee_official/">Instagram</a><a href="https://smartstore.naver.com/knitcoffee">스마트스토어</a></div><div class="kf-co">니트 커피 (knit coffee), 대표 이강민<br>사업자등록번호 714-21-01743<br>통신판매업 2024-서울중구-0555<br>서울특별시 중구 소월로2길 30 남산트라팰리스 상가동 107호<br>고객센터 <a href="tel:01084120613">010-8412-0613</a>, 평일 09:00–17:00<br><a href="mailto:knitcoffee00@gmail.com">knitcoffee00@gmail.com</a><br>국민은행 098937-04-011092, 이강민(니트커피)<br>Hosting by 카페24(주)<p><a href="/member/agreement.html">이용약관</a><a href="/member/privacy.html"><strong>개인정보처리방침</strong></a><a href="/shopinfo/guide.html">이용안내</a></p></div>'));
    f.classList.add('kc-done');
  }

  /* 상품 카드 */
  function idFrom(a) { var h = decodeURIComponent((a && a.getAttribute('href')) || ''); var m = h.match(/product_no=(\d+)/) || h.match(/\/product\/[^/]+\/(\d+)(\/|$)/); return m ? +m[1] : 0; }
  // 관리자에서 상품 사진을 새로 올리면(아는 파일 이름이 아니면) 새 사진을 그대로 쓴다
  var SEEN = '2fa39e87 33ab8c12 353bf5be 367c64e8 38925fe8 400f3ee0 4d29c800 551be2eb 587e4adb 7c4bc7a7 7d10fedd 81799654 8c339328 9692fb08 a2cb8985 a600f362 aa86be9a b309c7ea bc3cfd86 c0be88f8 c5fc3ffc c6492b9c c92114df d3559df0 d9d83a1c de986626 e1d73189'.split(' '); // 지금 등록된 상품 사진 파일 이름의 앞 여덟 글자
  function known(src) { var f = String(src || '').split('/').pop(); return !src || !!lightUrl(src) || String(src).indexOf(UP) === 0 || SEEN.indexOf(f.slice(0, 8)) > -1; }
  function card(x) {
    var p = P[x.no], own = p && known(x.src), pr = x.now ? won(x.now) + (p && p.from ? '부터' : '') + (x.was > x.now ? '<del>' + won(x.was) + '</del>' : '') : '';
    return '<a class="kf-ph" href="' + esc(x.href) + '" tabindex="-1" aria-hidden="true">' + (own ? pic(p.pics[0]) + (p.kg ? pic(p.kg, '', 'kf-hv') : '') : '<img class="kf-raw" src="' + esc(x.src) + '" alt="" loading="lazy">') + '</a><div class="kf-cp"><a href="' + esc(x.href) + '"><b>' + esc(p ? p.n : x.name) + '</b><i>' + esc(p ? (p.s ? p.s + ', ' : '') + p.d : x.taste) + '</i><span class="kf-pr">' + pr + '</span></a>' + (x.out ? '<span class="kf-out">품절</span>' : '<button type="button" class="mk-trigger" aria-label="' + esc((p ? p.k + ' ' + p.s : x.name).trim()) + ' 담기">담기</button>') + '</div>';
  }
  function read(li) {
    var a = $('.thumbnail a[href]', li), im = $('.thumbnail img', li);
    if (!a) return null;
    var q = $('.product_price', li), nm = $('.name', li), sm = $('.summary_desc', li);
    var strip = function (x) { if (!x) return ''; var c = x.cloneNode(true); $$('.displaynone', c).forEach(function (y) { y.remove(); }); return c.textContent.replace(/\s+/g, ' ').trim(); };
    return { no: idFrom(a), href: a.getAttribute('href'), src: im && (im.getAttribute('data-src') || im.getAttribute('src')), name: strip(nm), taste: strip(sm), now: num(li.getAttribute('data-price')) || num(strip(q)), was: num(li.getAttribute('data-custom')), out: !!$('.icon img[alt*="품절"]', li) };
  }
  // 지금 파는 상품과 가격은 전체 상품 화면에서 읽는다
  var stock;
  function goods() {
    return stock || (stock = fetch('/category/shop/24/', { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw Error(r.status); return r.text(); }).then(function (t) {
      var m = {}; $$('ul.prdList li[id^="anchorBoxId_"]', new DOMParser().parseFromString(t, 'text/html')).map(read).forEach(function (x) { if (x && x.now) m[x.no] = x; }); return m;
    }));
  }
  function item(x) { return '<li class="mk-box" data-mk-item data-no="' + x.no + '" data-name="' + esc(P[x.no] ? (P[x.no].k + ' ' + P[x.no].s).trim() : x.name) + '">' + card(x) + '</li>'; }
  function shelf(nos, base) {
    var ul = el('ul', 'kf-gd kf-sl', nos.map(function (n) { return item((base && base[n]) || { no: n, href: link(n) }); }).join(''));
    goods().then(function (g) { if (!Object.keys(g).length) return; var h = nos.filter(function (n) { return g[n]; }).map(function (n) { return item(g[n]); }).join(''); if (h) ul.innerHTML = h; }).catch(function () {});
    return ul;
  }
  function list() {
    var ul = $('.mk-list ul.prdList'); if (!ul) return;
    document.body.classList.add('kc-list');
    if (/\/45\//.test(path)) return;
    ul.classList.add('kf-gd');
    var draw = function () {
      var n = 0;
      $$('li[id^="anchorBoxId_"]', ul).forEach(function (li) {
        n++; if (li.hasAttribute('data-kc')) return;
        var x = read(li), d = $('.description', li), th = $('.thumbnail', li); if (!x || !d || !x.now) return;
        li.setAttribute('data-kc', x.no); li.setAttribute('data-mk-item', ''); li.setAttribute('data-name', P[x.no] ? (P[x.no].k + ' ' + P[x.no].s).trim() : x.name);
        d.classList.add('kc-old'); th.classList.add('kc-old'); li.appendChild(el('div', 'kf-card mk-box', card(x)));
        li.style.order = !/sort_method=/.test(location.search) && ORDER.indexOf(x.no) > -1 ? ORDER.indexOf(x.no) : 99;
      });
      ul.classList.toggle('kf-4', n % 4 === 0);
    };
    draw(); new MutationObserver(draw).observe(ul, { childList: true });
    var en = { 'Shop All': '전체', '원두': 'Coffee', 'Coffee Beans': 'Coffee', '드립백': 'Drip Bags', '머천다이즈': 'Merchandise', '굿즈': 'Merchandise' };
    $$('.mk-side > a').forEach(function (a) { var t = a.textContent.trim(); if (en[t]) a.textContent = en[t]; if (a.getAttribute('href') === path) a.setAttribute('aria-current', 'page'); });
  }
  function home() {
    var old = $('.mk-home'); if (!old || !/^\/(index\.html)?$/.test(path)) return;
    document.body.classList.add('kc-home');
    var base = {}; $$('.mk-items > li', old).forEach(function (li) { var a = $('.mk-name', li), p = $('.mk-price', li), n = +li.getAttribute('data-no'); if (a && p && P[n]) base[n] = { no: n, href: a.getAttribute('href'), now: num(p.textContent) }; });
    var HERO = [['h1', 'Seoul Station', '매장 보기', '/about.html'], ['h2', 'Coffee', '원두 보기', GROUPS[0][1]], ['h3', 'Market Bag', '상품 보기', link(40)]];
    var wide = function (f, alt, first, b) { var im = function (x) { return '<img src="' + PIC + x + '.webp" alt="' + alt + '"' + (first ? ' fetchpriority="high"' : ' loading="lazy"') + '>'; }; return '<picture><source media="(max-width:760px)" srcset="' + PIC + f + '-m.webp">' + im(b ? f + '-a' : f) + '</picture>' + (b ? '<span class="kf-b">' + im(f + '-b') + '</span>' : ''); };
    var n = el('div', 'kf-home', '<h1 class="kc-sr">Knit Coffee 니트커피</h1><section class="kf-top" aria-label="매장과 제품 사진"><div class="kf-hs" tabindex="0">' + HERO.map(function (h, i) { return '<a href="' + h[3] + '"' + (i ? ' class="kf-half"' : '') + '>' + (i ? pic(h[0], '') : wide(h[0], '', true)) + '<span class="kf-hc"><b>' + h[1] + '</b><span class="kf-out">' + h[2] + '</span></span></a>'; }).join('') + '</div><div class="kf-dt">' + HERO.map(function (h, i) { return '<button type="button" data-i="' + i + '" aria-label="' + h[1] + '"></button>'; }).join('') + '</div></section><section class="kf-sc"><h2><a href="' + GROUPS[0][1] + '">Coffee</a></h2></section><section class="kf-sc"><h2><a href="' + GROUPS[1][1] + '">Drip Bags</a><a href="' + GROUPS[2][1] + '">Merchandise</a></h2></section><a class="kf-sr" href="/about.html">' + pic('f-bar', '니트커피 매장 앞') + '<div><h2>Seoul Station</h2><p>서울 중구 소월로2길 30</p><p>' + hours() + '</p></div></a>');
    var s = $$('.kf-sc', n); s[0].appendChild(shelf([11, 26, 28], base)); s[1].appendChild(shelf([24, 25, 40], base));
    old.parentNode.replaceChild(n, old);
    var hs = $('.kf-hs', n), dots = $$('.kf-dt button', n), calm = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    var at = function () { var i = Math.round(hs.scrollLeft / hs.clientWidth); dots.forEach(function (d, k) { if (k === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); }); };
    hs.addEventListener('scroll', at, { passive: true }); at();
    dots.forEach(function (d, i) { d.onclick = function () { hs.scrollTo({ left: hs.clientWidth * i, behavior: calm ? 'auto' : 'smooth' }); }; });
  }

  /* 상품 상세 */
  function productNo() {
    if (!/\/product\//.test(path)) return 0;
    var m = location.search.match(/product_no=(\d+)/) || decodeURIComponent(path).match(/\/product\/[^/]+\/(\d+)(\/|$)/);
    return m ? +m[1] : 0;
  }
  var picked = 0;
  function options() {
    // 카페24 테마는 옵션을 고르면 화면을 맨 위로 올린다. 고른 옵션이 보이도록 그 움직임만 막는다
    if (window.jQuery) { var fly = window.jQuery.fn.animate; window.jQuery.fn.animate = function (o) { if (o && typeof o === 'object' && 'scrollTop' in o && Date.now() - picked < 1500 && this.is('html,body')) return this; return fly.apply(this, arguments); }; }
    $$('.productOption select').forEach(function (s) {
      var box = el('div', 'kc-opt'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', s.getAttribute('option_title') || '옵션');
      s.parentNode.insertBefore(box, s); s.classList.add('kc-sr'); s.tabIndex = -1; s.setAttribute('aria-hidden', 'true');
      var draw = function () {
        box.textContent = '';
        var real = Array.prototype.filter.call(s.options, function (o) { return o.value !== '*' && o.value !== '**'; });
        if (!real.length) { box.appendChild(el('span', 'kc-wait', '용량을 먼저 골라 주세요')); return; }
        real.forEach(function (o) {
          var b = el('button', s.value === o.value ? 'on' : ''), sold = /품절/.test(o.text);
          var ds0 = $$('.productOption select'), kw = function (v) { var d = window.option_stock_data; try { d = typeof d === 'string' ? JSON.parse(d) : d; } catch (e) { d = 0; } for (var k in d || {}) if (String(d[k].option_value).split('-')[0] === v) return num(String(parseInt(d[k].option_price, 10))); return 0; }, wo = ds0[0] === s && real.length > 1 && kw(o.value) !== kw(real[real[0] === o ? 1 : 0].value) ? kw(o.value) : 0;
          if (wo) b.setAttribute('data-won', won(wo));
          b.type = 'button'; b.textContent = o.text.replace(/\s*\([^)]*\)/g, '').replace(/\s*\[품절\]/, '').trim() + (sold ? ' 품절' : '');
          b.title = o.text; b.disabled = o.disabled || sold; b.setAttribute('aria-pressed', s.value === o.value);
          b.onclick = function () {
            if (s.value === o.value) return;
            picked = Date.now(); var ds = $$('.productOption select'), nx = ds[ds.indexOf(s) + 1], was = nx && nx.selectedIndex > 0 && nx.value.charAt(0) !== '*' ? nx.options[nx.selectedIndex].text.replace(/\s*\([^)]*\)/g, '').trim() : '';
            s.value = o.value;
            if (window.jQuery) window.jQuery(s).trigger('change'); else s.dispatchEvent(new Event('change', { bubbles: true }));
            all();
            if (was) setTimeout(function () { var again = $$('button', nx.previousElementSibling).filter(function (x) { return x.textContent === was && !x.disabled; })[0]; if (again) again.click(); }, 60);
          };
          box.appendChild(b);
        });
      };
      s.kcDraw = draw; draw(); s.addEventListener('change', onPick); if (window.jQuery) window.jQuery(s).on('change.kf', onPick);
      new MutationObserver(draw).observe(s, { childList: true });
      if (window.jQuery) window.jQuery(s).on('change.kc', function () { setTimeout(all, 0); });
    });
    function all() { var n = $('.kc-miss'); if (n && $$('.productOption select[required]').every(function (s) { return s.value !== '*' && s.value !== '**'; })) n.parentNode.removeChild(n); $$('.productOption select').forEach(function (s) { if (s.kcDraw) s.kcDraw(); }); }
    var ss = $$('.productOption select'); if (ss.length > 1 && ss[0].value === '*') { var pick = function () { if (ss[0].value === '*') { var f = $('.kc-opt button:not(:disabled)'); if (f) f.click(); } }; if (document.readyState === 'complete') setTimeout(pick, 200); else addEventListener('load', function () { setTimeout(pick, 200); }); }
    // 옵션을 고르지 않고 누르면 별도 창 대신 그 자리에서 알려 준다
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.infoArea .productAction .btnSubmit, .infoArea .productAction .actionCart') || $('.option_products .option_product')) return;
      var miss = $$('.productOption select[required]').filter(function (s) { return s.value === '*' || s.value === '**'; });
      if (!miss.length) return;
      e.preventDefault(); e.stopImmediatePropagation();
      var box = $('.productOption'), n = $('.kc-miss') || el('p', 'kc-miss');
      n.setAttribute('role', 'alert');
      n.textContent = miss.map(function (s) { return s.getAttribute('option_title'); }).join(', ') + ' 옵션을 선택해 주세요';
      box.appendChild(n); box.scrollIntoView({ block: 'center' });
    }, true);
    var t = $('#totalProducts'); if (t) new MutationObserver(function () { rowText(); setTimeout(all, 0); if (Date.now() - picked < 1500) { var rs = $$('.option_products .option_product'); if (rs.length > 1) { var x = $('.option_box_del', rs[0]); if (x) x.click(); } } }).observe(t, { childList: true, subtree: true });
  }
  // 고른 상품 줄의 글자만 짧게: '1kg/에스프레소(+₩33,000)' → '1kg, 에스프레소'
  function rowText() {
    $$('#totalProducts .option_product p.product span').forEach(function (s) {
      if (s.children.length) return;
      var o = s.textContent, n = o.replace(/\s*\([^)]*\)/g, '').replace(/\s*\/\s*/g, ', ').trim(); if (n && n !== o) s.textContent = n;
    });
  }
  // 고른 용량에 맞춰 사진과 가격을 바꾼다
  function onPick() {
    setTimeout(function () {
      var s = $$('.productOption select'), p = P[productNo()], g = $('.kf-gal'), h = $('.kc-price'); if (!s.length || !p) return;
      var plus = 0, add = function (o) { var m = o && o.text.match(/\(\s*\+\s*₩?\s*([\d,]+)/); return m ? num(m[1]) : 0; };
      if (s[0].selectedIndex > 0) { var last = s[s.length - 1], real = Array.prototype.filter.call(last.options, function (o) { return o.value !== '*' && o.value !== '**'; }); plus = add(s[0].options[s[0].selectedIndex]); if (s.length > 1 && real.length) plus = add(last.selectedIndex > 0 && last.value.charAt(0) !== '*' ? last.options[last.selectedIndex] : real[0]); }
      if (h && h.kf) h.firstChild.textContent = won(h.kf + plus);
      if (g && p.white) { var w = s.some(function (x) { return /화이트/.test((x.options[x.selectedIndex] || {}).text || ''); }) ? 1 : 0, wi = $$('img', g)[w]; if (wi) g.scrollLeft = wi.offsetLeft - g.offsetLeft; }
      if (g && p.kg) { var want = /1\s*kg/i.test(s[0].value + ' ' + ((s[0].options[s[0].selectedIndex] || {}).text || '')) ? p.kg : p.pics[0], im = $('img', g), u = PIC + want + '.webp'; if (im.src !== u) { im.src = u; g.scrollLeft = 0; } }
    }, 60);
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
    var now = num(($('#span_product_price_text') || {}).textContent), was = num(($('.product_custom_css td', info) || {}).textContent), sum = $('.summary_desc_css td', info);
    var h = el('div', 'kc-head', '<h1>' + esc(a ? a.n : (old ? old.textContent.trim() : '')) + '</h1><p class="kc-k">' + esc(a ? (a.s ? a.s + ', ' : '') + a.d : (sum ? sum.textContent.trim() : '')) + '</p>' + (now ? '<p class="kc-price"><span>' + won(now) + '</span>' + (was > now ? '<del>' + won(was) + '</del>' : '') + '</p>' : ''));
    if (now) { opt.insertBefore(h, opt.firstChild); $('.kc-price', h).kf = now; document.body.classList.add('kc-head-on'); }
    var area = $('.xans-product-detail .imgArea'), main = $('.jsThumbnail', area || document) || $('.prdImg .thumbnail', area || document), src = main && main.getAttribute('data-src') || (($('.BigImage') || {}).src);
    if (a && area && known(src)) { area.appendChild(el('div', 'kf-gal', a.pics.map(function (f, i) { return pic(f, i ? '' : a.n); }).join(''))); $$('.kf-gal img', area).forEach(function (im, i) { if (i < 2) im.loading = 'eager'; }); document.body.classList.add('kf-gal-on'); }
    options();
    if (a && !a.from && old) $$('#totalProducts td, #totalProducts td p').forEach(function (n) { if (!n.children.length && n.textContent.trim() === old.textContent.trim()) n.textContent = a.s || a.k; });

    var add = $('.xans-product-additional .additional-inner') || $('.xans-product-additional'); if (!add) return;
    var body = $('#prdDetail', add), side = el('div', 'kf-side');
    var dl = $('.delivery_price_css td', info), del = dl ? dl.textContent.replace(/\s+/g, ' ').trim().replace(/₩\s*([\d,]+)/g, '$1원').replace(/원\s*\(([\d,]+원)\s*이상 구매 시 무료\)/, '원, $1부터 무료') : '';
    var rows = (a && a.rows && body && a.img.some(function (f) { return body.innerHTML.indexOf(f) > -1; })) ? a.rows : [];
    side.innerHTML = '<dl class="kc-rows">' + rows.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd>' + (x[2] ? '<dd>' + x[2] + '</dd>' : '') + '</div>'; }).join('') + '<div><dt>출고</dt><dd>' + SHIP + '</dd></div>' + (del ? '<div><dt>배송비</dt><dd>' + esc(del) + '</dd></div>' : '') + '</dl>';
    if (rows.length) body.classList.add('kc-hide'); // 설명 그림 속 내용을 글로 옮겼을 때만 그림을 감춘다
    if (rows.length && a.brew) side.appendChild(fold('내리는 법', null, [el('ol', 'kc-brew', BREW.map(function (x) { return '<li>' + x + '</li>'; }).join(''))]));
    var act = $('.productAction', info); if (act) act.parentNode.insertBefore(side, act.nextSibling); else opt.appendChild(side);
    // 쿠폰 줄은 카페24 배너에 쿠폰 문구가 있을 때만 보인다
    var tries = 0, tm = setInterval(function () {
      var b = $('.top-banner .top-banner__link'), m = b && b.textContent.match(/가입.*?([\d,]{4,})/);
      if (m) $('dl', side).appendChild(el('div', '', '<dt>쿠폰</dt><dd>회원가입 시 ' + won(num(m[1])) + '</dd>'));
      if (m || ++tries > 20) clearInterval(tm);
    }, 300);
    var folds = $$('#purchase-info > .ec-base-fold', add), rv = $('#prd-review', add), qa = $('#prd-qna', add) || $$('.ec-base-fold', add).filter(function (x) { return /상품문의/.test(x.textContent.slice(0, 200)) && x.id !== 'prd-review'; })[0];
    var c = function (x) { var n = x && $('.board-count', x); return n ? num(n.textContent) : 0; };
    var wrap = el('div', 'kc-folds');
    if (rv) rv.style.display = 'none'; // 후기 칸은 보이지 않게 한다(대표 결정)
    [!rows.length && body && body.querySelector('img,p') && fold('상세 보기', null, [body]), qa && fold('상품 문의', c(qa) || null, [qa]), fold('결제와 배송', null, folds.slice(0, 2)), fold('교환과 반품', null, folds.slice(2))].forEach(function (d) { if (d) wrap.appendChild(d); });
    add.appendChild(wrap);
    // 옆에 따라오는 구매 칸이 아래 글 위로 겹치지 않게, 아래 내용은 사진과 구매 칸이 든 상자 밖에 둔다
    var pd = info.parentNode, low = add.closest('.xans-product-additional') || add; if (low.parentNode === pd) pd.parentNode.insertBefore(low, pd.nextSibling);
    if (a) { var m = el('section', 'kf-sc kf-more', '<h2>함께 보기</h2>'); m.appendChild(shelf([11, 26, 28, 24, 25, 40].filter(function (n) { return n !== no && P[n].n !== a.n; }).slice(0, 3))); add.appendChild(m); }
    // 휴대폰: 구매 버튼이 화면에 없을 때만 아래에 담기 버튼을 둔다
    var go = act && $('#actionCart, .actionCart', act);
    if (go && window.IntersectionObserver && !$('.productAction .soldout:not(.displaynone)', info)) {
      var bar = el('div', 'kf-bar', '<button type="button"></button>'), bt = $('button', bar); document.body.appendChild(bar);
      var tell = function () {
        var r = $$('.option_products .option_product', info), pr = $('.kc-price span', h), one = r.length === 1 && $('p.product span', r[0]), t = one ? num(($('.price .ec-front-product-item-price', r[0]) || {}).textContent) : 0, x = (one ? '<span>' + esc(one.textContent.trim()) + '</span>' : '') + '<span>' + (t ? won(t) : pr ? pr.textContent : '') + '</span><span>장바구니 담기</span>';
        if (bt.kf !== x) { bt.kf = x; bt.innerHTML = x; }
      };
      tell(); var tp = $('#totalProducts'), later = function () { setTimeout(tell, 80); }, mo = { childList: true, subtree: true, characterData: true }; if (tp) new MutationObserver(later).observe(tp, mo); new MutationObserver(later).observe(h, mo);
      $('button', bar).onclick = function () { go.click(); };
      new IntersectionObserver(function (es) { bar.classList.toggle('on', !es[es.length - 1].isIntersecting); }).observe(act);
    }
  }

  /* 매장 */
  function about() {
    var o = $('#contents .about'); if (!o) return;
    var box = {}; $$('.about__info-box', o).forEach(function (b) { var t = $('.about__txt--title', b), v = t && t.nextElementSibling; if (!v) return; if (t.textContent.trim() === '매장 영업시간') v.innerHTML = hours(1); /* 카페24 원본에는 예전 시간이 적혀 있다 */ box[t.textContent.trim()] = v.innerHTML.trim(); });
    var n = el('div', 'kf-st', '<div class="kf-s1">' + pic('f-counter', '서울역 니트커피 매장') + '</div><div class="kf-s2"><h1>Seoul Station</h1><p>' + (box['주소'] || '서울 중구 소월로2길 30').replace(' (남대문로5가)', '').replace(' 카페 니트커피', '') + '</p>' + '<p>' + hours(1) + '</p>' + '<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('니트커피 서울 중구 소월로2길 30') + '">지도 보기</a></div><div class="kf-s4">' + pic('f-cup', '플랫 화이트') + '</div><div class="kf-s5">' + pic('f-plate', '니트커피 간판') + '</div>');
    o.parentNode.insertBefore(n, o); document.body.classList.add('kc-about-on'); var cn = $('link[rel=canonical]'); if (cn) cn.href = 'https://knitcoffee.co.kr/about.html'; document.title = 'Store - 니트커피';
  }

  /* 로그인: 카페24 화면 그대로, 로고와 색만 맞춘다 */
  function login() {
    var i = $('#ecpp_intro'); if (!i) return;
    document.body.classList.add('kf-login'); i.appendChild(el('a', 'kf-lg', LOGO)).href = '/';
  }

  /* 장바구니 */
  function cart() {
    if (!/\/order\/basket/.test(path)) return;
    var pk = $('.xans-order-basketpackage'); if (!pk) return;
    document.body.classList.add('kc-cart');
    $$('.ec-base-prdInfo', pk).forEach(function (r) {
      var a = $('.prdName a', r), p = P[idFrom(a) || idFrom($('.thumbnail a', r))]; if (a && p) { a.textContent = p.n; var o = $('.optionStr', r); if (!o && p.s) a.parentNode.insertAdjacentHTML('afterend', '<p class="kc-ko">' + p.s + '</p>'); }
      $$('.optionStr', r).forEach(function (o) { o.textContent = o.textContent.replace(/^\s*\[옵션:\s*/, '').replace(/\]\s*$/, '').replace(/\s*\/\s*/g, ', ').replace(/\s*\([^)]*\)/g, ''); if (p && p.kg && /1\s*kg/i.test(o.textContent)) { var im = $('.thumbnail img', r); if (im) im.src = UP + p.kg + '.webp'; } });
    });
    var tabs = $$('.xans-order-tabinfo .menu a', pk); if (tabs.some(function (t) { return /해외/.test(t.textContent) && num(t.textContent) > 0; })) document.body.classList.add('kc-abroad');
    var sum = num(($('.total_product_price_display_front', pk) || {}).textContent), ship = num(($('.total_delv_price_front', pk) || {}).textContent), all = $('.cart-total .sticky', pk);
    $$('.cart-total a, .cart-total button', pk).forEach(function (b) { if (/전체상품주문/.test(b.textContent)) { b.textContent = '주문하기'; b.classList.add('kc-order'); } if (/선택상품주문/.test(b.textContent)) b.classList.add('kc-sel'); });
    if (all && ship && sum && sum < FREE_SHIPPING) (function (k, o) { if (o) o.parentNode.insertBefore(k, o.nextSibling); else all.appendChild(k); })(el('p', 'kc-free', won(FREE_SHIPPING - sum) + ' 더 담으면 무료 배송'), $('.kc-order', pk));
    var off = $('#total_benefit_price_title_area', pk); if (off && !num((off.querySelector('.data') || off).textContent)) off.classList.add('kc-zero');
    var e = $('.xans-order-empty', pk); if (e && !$('.ec-base-prdInfo', pk)) e.insertAdjacentHTML('afterend', '<p class="kc-go"><a class="mk-action" href="/category/shop/24/">전체 상품 보기</a></p>');
  }

  /* 담은 뒤 옆에서 나오는 창 */
  function layer() {
    var fix = function () {
      var c = $('#cart-layer'); if (!c || c.hasAttribute('data-kc')) return; c.setAttribute('data-kc', '');
      var h = $('.header h2', c); if (h) h.textContent = '장바구니에 담았습니다';
      $$('.prdList .item', c).forEach(function (li) {
        var a = $('.name a', li), p = a && P[idFrom(a) || idFrom($('.thumbnail a', li))]; if (!p) return;
        a.textContent = p.n; var o = $('.option', li), ti = p.kg && o && /1\s*kg/i.test(o.textContent) && $('.thumbnail img', li), v = o && o.textContent.replace(/^\s*\[?\s*(옵션\s*:)?/, '').replace(/\]\s*$/, '').replace(/\s*\([^)]*\)/g, '').replace(/\s*\/\s*/g, ', ').trim();
        if (ti) ti.src = UP + p.kg + '.webp'; if (o) { o.textContent = (v ? v : p.from ? '' : p.s); }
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
    var ul = $('.xans-search-result ul.prdList'); if (ul) ul.classList.add('kf-gd');
    $$('.xans-search-result ul.prdList > li').forEach(function (li) {
      var x = read(li), d = $('.description', li), th = $('.thumbnail', li); if (!x || !d || !x.now) return;
      d.classList.add('kc-old'); th.classList.add('kc-old'); x.out = false; li.appendChild(el('div', 'kf-card mk-box', card(x)));
      var b = $('.kf-card .mk-trigger', li); if (b) b.remove(); // 검색 화면에는 카페24의 빠른 담기 창이 없다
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

  function start() { [returns, nav, footer, home, list, detail, about, cart, layer, search, board, login].forEach(run); root.classList.add('kc-ready'); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
