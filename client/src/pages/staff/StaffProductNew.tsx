import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { StaffLayout, useStaff } from "@/components/StaffLayout";
import StaffQueryError from "@/components/StaffQueryError";
import { ProductDetailEditor, emptyDetailFields } from "@/pages/admin/ProductDetailEditor";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMsg, won } from "@/lib/format";
import { canRegisterStaffProduct, staffProductSchema } from "@shared/staff-product";
import { productDetailKind } from "@shared/product-detail-kind";
import type { ProductCategory } from "@shared/schema";

export default function StaffProductNew() {
  const { data: me } = useStaff();
  return (
    <StaffLayout title="상품 등록" subtitle="도매 상품">
      {me && canRegisterStaffProduct(me) ? <ProductForm key={me.id} /> : (
        <div className="space-y-4 py-6">
          <p role="alert">상품 등록은 매니저만 할 수 있습니다.</p>
          <Link href="/staff" className="s-pill line">직원 홈으로</Link>
        </div>
      )}
    </StaffLayout>
  );
}

function ProductForm() {
  const categories = useQuery<ProductCategory[]>({ queryKey: ["/api/product-categories"], staleTime: 0 });
  const options = (categories.data ?? []).filter(c => c.active === 1);
  const [category, setCategory] = useState("");
  const [template, setTemplate] = useState<"blend" | "single">("blend");
  const [detail, setDetail] = useState(emptyDetailFields);
  const [thumbnail, setThumbnail] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");
  const selected = options.find(c => c.key === category);
  const kind = productDetailKind(category, selected);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !selected) return;
    const fields = new FormData(event.currentTarget);
    const parsed = staffProductSchema.safeParse({
      name: fields.get("name"), category, origin: fields.get("origin"),
      price: Number(fields.get("price")), minOrderQty: Number(fields.get("minimum")),
      available: fields.get("sale") === "on", detailTemplate: template, detail, thumbnail, images,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(issue?.code === "custom" ? issue.message : "상품명, 판매 단가, 최소 수량과 상세 내용을 확인해 주세요.");
      return;
    }
    const product = parsed.data;
    if (!window.confirm(`${product.name} · ${won(product.price)} (부가세 별도)\n주문 사이트에 ${product.available ? "판매 중" : "품절"}으로 등록할까요?`)) return;
    setSaving(true);
    setError("");
    try {
      await apiRequest("POST", "/api/staff/products", product);
      void queryClient.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith("/api/products") ||
        ["/api/admin/offer-list", "/api/staff/bean-orders", "/api/staff/bean-stock"].includes(String(q.queryKey[0])) });
      setCreated(product.name);
      window.scrollTo(0, 0);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (/^(401|403):/.test(message)) void queryClient.invalidateQueries({ queryKey: ["/api/staff/me"] });
      if (/^400:/.test(message)) void categories.refetch();
      setError(/^(400|403|409):/.test(message) ? errMsg(err) :
        "등록 결과를 확인할 수 없습니다. 다시 등록하기 전에 관리자에게 상품 목록 확인을 요청해 주세요.");
    } finally {
      setSaving(false);
    }
  }

  if (created) return (
    <div className="space-y-4 py-6">
      <p role="status" className="break-words"><strong>{created}</strong> 상품을 등록했습니다.</p>
      <p className="text-sm text-muted-foreground">발주나 매장 주문 전에 관리자에게 매입 단가 입력을 요청해 주세요.</p>
      <button type="button" className="s-pill wide" onClick={() => {
        setCreated(""); setCategory(""); setTemplate("blend"); setDetail(emptyDetailFields); setThumbnail(""); setImages([]);
      }}>다른 상품 등록</button>
      <Link href="/staff" className="s-pill line">직원 홈으로</Link>
    </div>
  );

  return (
    <form onSubmit={submit} className="mt-4 space-y-4 pb-6">
      <fieldset disabled={saving} className="min-w-0 space-y-4">
        <div>
          <label className="s-label" htmlFor="staff-product-name">상품명 (중량·규격 포함)</label>
          <input id="staff-product-name" name="name" className="s-input" placeholder="예) 블렌드 1kg" required maxLength={200} pattern=".*\S.*" />
        </div>
        <div>
          <label className="s-label" htmlFor="staff-product-category">상품 분류</label>
          <select id="staff-product-category" required className="s-input" value={selected ? category : ""} onChange={e => {
            setCategory(e.target.value);
            setTemplate(e.target.value === "blend" ? "blend" : "single");
          }}>
            <option value="">{categories.isLoading ? "불러오는 중…" : "분류 선택"}</option>
            {options.map(c => <option key={c.key} value={c.key}>{[c.groupLabel,c.label].filter(Boolean).join(" › ")}</option>)}
          </select>
          {categories.isError && <StaffQueryError subject="상품 분류" error={categories.error} retry={categories.refetch} />}
          {categories.isSuccess && !options.length && <p role="alert">사용 가능한 분류가 없습니다. 대표에게 분류 추가를 요청해 주세요.</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="s-label" htmlFor="staff-product-price">판매 단가 (원, 부가세 별도)</label>
            <input className="s-input" id="staff-product-price" name="price" type="number" inputMode="numeric" required min="1" step="1" />
          </div>
          <div>
            <label className="s-label" htmlFor="staff-product-min">최소 주문 수량</label>
            <input className="s-input" id="staff-product-min" name="minimum" type="number" inputMode="numeric" min="0" step="1" placeholder="제한 없음" />
          </div>
        </div>
        <div>
          <label className="s-label" htmlFor="staff-product-origin">원산지·상품 설명 (선택)</label>
          <input className="s-input" id="staff-product-origin" name="origin" maxLength={2000} />
        </div>
        <details className="border-y">
          <summary className="cursor-pointer py-3 text-sm font-semibold">상세 정보 · 썸네일 · 사진 (선택)</summary>
          <ProductDetailEditor
            template={template} setTemplate={setTemplate}
            productInfoTitle={kind.coffee ? undefined : kind.title}
            detail={detail} setDetail={(key, value) => setDetail(prev => ({ ...prev, [key]: value }))}
            thumbnail={thumbnail} setThumbnail={setThumbnail} images={images} setImages={setImages}
          />
        </details>
        <div>
          <label className="s-label" htmlFor="staff-sale">주문 사이트 표시 상태</label>
          <select className="s-input" id="staff-sale" name="sale">
            <option value="on">판매 중</option><option value="off">품절</option>
          </select>
        </div>
      </fieldset>
      <p className="text-xs leading-5 text-muted-foreground">등록하면 거래처에 바로 표시됩니다.<br />수정·삭제는 관리자에게 요청해 주세요.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <button type="submit" className="s-pill wide" disabled={!selected || saving || categories.isError}>
        {saving ? "등록 중…" : "상품 등록"}
      </button>
    </form>
  );
}
