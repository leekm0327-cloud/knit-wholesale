(() => {
  const $ = id => document.getElementById(id);
  const out = $("c-out");
  if (out) {
    const calc = () => {
      const perKg = Number($("c-bean").value), dose = Number($("c-dose").value), cups = Number($("c-cups").value);
      if (!(dose > 0 && cups > 0)) { out.textContent = "사용량과 잔 수를 입력해 주세요."; return; }
      const kg = Math.round(dose * cups * 26 / 100) / 10;
      out.innerHTML = `<b>한 잔 약 ${Math.round(perKg * dose / 1000).toLocaleString("ko-KR")}원</b><span>한 달 약 ${kg.toLocaleString("ko-KR")}kg, 원두값 약 ${Math.max(1, Math.round(kg * perKg / 10000)).toLocaleString("ko-KR")}만 원</span>`;
    };
    ["c-bean", "c-dose", "c-cups"].forEach(id => $(id).addEventListener("input", calc));
    calc();
  }
  // 어느 광고나 검색에서 왔는지 문의에 함께 적는다. 광고 주소에 붙인 utm 값만 읽는다.
  const q = new URLSearchParams(location.search);
  const from = [q.get("utm_source"), q.get("utm_term")].filter(Boolean).join(" / ").slice(0, 80);
  const form = $("ask-form"), result = $("ask-result"), button = form.querySelector("button");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (button.disabled) return;
    const d = Object.fromEntries(new FormData(form));
    d.inquiryType = "wholesale";
    d.businessName = d.businessName.trim() || "상호 미정";
    d.message = (d.message.trim() || "원두 납품과 샘플 상담을 원합니다.") + `\n\n(원두 납품 소개에서 접수${from ? `, 유입: ${from}` : ""})`;
    button.disabled = true; result.textContent = "접수하고 있습니다.";
    try {
      const r = await fetch("/api/inquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.message);
      form.reset();
      result.innerHTML = '접수되었습니다. 남겨 주신 연락처로 연락드리겠습니다. 사업자번호가 있다면 <a href="/#/register">거래처 가입</a>을 해 두세요. 승인되면 바로 샘플을 신청할 수 있습니다.';
    } catch (err) {
      result.textContent = err instanceof TypeError || !err.message ? "접수하지 못했습니다. 잠시 후 다시 시도하거나 카카오톡으로 문의해 주세요." : err.message;
    } finally { button.disabled = false; }
  });
})();
