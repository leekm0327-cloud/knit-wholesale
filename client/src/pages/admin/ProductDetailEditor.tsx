import { PRODUCT_SPEC_FIELDS } from "@shared/product-detail-kind";
import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ImagePlus, X } from "lucide-react";

export type DetailFields = {
  specifications: string;
  compatibility: string;
  tagline: string;
  blendRatio: string; // (레거시) 자유 입력 블렌드 구성 — 하위호환 표시용
  blendComponents: string; // 블렌드 구성 항목 JSON: [{ name, ratio }] (최대 5개)
  recommendedUse: string;
  country: string;
  region: string;
  farm: string;
  farmer: string;
  variety: string;
  process: string;
  altitude: string;
  flavorNotes: string;
  roastLevel: string;
  description: string;
  // B-1: 원두 상세정보 강화
  tastingNotes: string;
  acidity: string;
  body: string;
  brewMethods: string;
  originProcess: string;
  // 권장 레시피 — 에스프레소/필터 중 택1
  recipeType: string; // "" | "espresso" | "filter"
  espBasket: string;
  espTemp: string;
  espDose: string;
  espYield: string;
  espTime: string;
  // 권장 레시피 — 필터 (모두 선택 입력)
  filDripper: string;
  filPaper: string;
  filDose: string;
  filGrind: string;
  filWater: string;
  filTemp: string;
  filTime: string;
};

export const emptyDetailFields: DetailFields = {
  specifications: "",
  compatibility: "",
  tagline: "",
  blendRatio: "",
  blendComponents: "",
  recommendedUse: "",
  country: "",
  region: "",
  farm: "",
  farmer: "",
  variety: "",
  process: "",
  altitude: "",
  flavorNotes: "",
  roastLevel: "",
  description: "",
  tastingNotes: "",
  acidity: "",
  body: "",
  brewMethods: "",
  originProcess: "",
  recipeType: "",
  espBasket: "",
  espTemp: "",
  espDose: "",
  espYield: "",
  espTime: "",
  filDripper: "",
  filPaper: "",
  filDose: "",
  filGrind: "",
  filWater: "",
  filTemp: "",
  filTime: "",
};

// 산미/바디 1~5 선택 옵션
export const RATING_OPTIONS = ["1", "2", "3", "4", "5"] as const;

type Props = {
  productInfoTitle?: string;
  template: "blend" | "single";
  setTemplate: (t: "blend" | "single") => void;
  detail: DetailFields;
  setDetail: (key: keyof DetailFields, value: string) => void;
  thumbnail: string;
  setThumbnail: (v: string) => void;
  images: string[];
  setImages: (v: string[]) => void;
};

// 블렌드 구성 입력기 — 이름 + 비율(%) 최대 5줄. value/onChange 는 JSON 문자열([{name,ratio}]).
function BlendComposition({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  let arr: { name: string; ratio: string }[] = [];
  try {
    const p = JSON.parse(value || "[]");
    if (Array.isArray(p)) arr = p.map((x) => ({ name: String(x?.name ?? ""), ratio: String(x?.ratio ?? "") }));
  } catch {}
  const rows = arr.length > 0 ? arr : [{ name: "", ratio: "" }];
  const commit = (next: { name: string; ratio: string }[]) => onChange(JSON.stringify(next));
  const update = (i: number, key: "name" | "ratio", v: string) =>
    commit(rows.map((r, idx) => (idx === i ? { ...r, [key]: v } : r)));
  const add = () => { if (rows.length < 5) commit([...rows, { name: "", ratio: "" }]); };
  const remove = (i: number) => { const next = rows.filter((_, idx) => idx !== i); commit(next); };

  return (
    <div className="space-y-1.5">
      <Label className="text-xs">
        블렌드 구성 <span className="font-normal text-muted-foreground">(원두 이름 + 비율, 최대 5개)</span>
      </Label>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              className="flex-1"
              value={r.name}
              onChange={(e) => update(i, "name", e.target.value)}
              placeholder="예: Brazil Cerrado Fin Cup Natural"
              aria-label={`원두 ${i+1} 이름`} data-testid={`input-blend-name-${i}`}
            />
            <div className="flex w-24 shrink-0 items-center gap-1">
              <Input
                value={r.ratio}
                onChange={(e) => update(i, "ratio", e.target.value)}
                placeholder="40"
                aria-label={`원두 ${i+1} 비율`} data-testid={`input-blend-ratio-${i}`}
              />
              <span className="text-xs text-muted-foreground">%</span>
            </div>
            <button
              type="button"
              onClick={() => remove(i)}
              className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
              aria-label={`원두 ${i+1} 구성 삭제`}
              data-testid={`button-remove-blend-${i}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {rows.length < 5 && (
        <Button type="button" variant="outline" size="sm" onClick={add} data-testid="button-add-blend-component">
          + 구성 추가
        </Button>
      )}
    </div>
  );
}

export function ProductDetailEditor({ template, setTemplate, detail, setDetail, thumbnail, setThumbnail, images, setImages, productInfoTitle }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const thumbnailRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  function handleFiles(files: FileList | null) {
    if (!files) return;
    const list = Array.from(files);
    if (images.length + list.length > 10) {
      toast({ title: "이미지는 최대 10장", description: "10장을 초과해 첨부할 수 없습니다.", variant: "destructive" });
      return;
    }
    const next: (string | undefined)[] = new Array(list.length);
    let remaining = list.length;
    if (remaining === 0) return;
    list.forEach((file, index) => {
      if (file.size > 5 * 1024 * 1024) {
        toast({ title: "이미지 크기 초과", description: `${file.name}은 5MB를 초과합니다.`, variant: "destructive" });
        remaining -= 1;
        if (remaining === 0) setImages([...images, ...next.filter((src): src is string => typeof src === "string")]);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") next[index] = reader.result;
        remaining -= 1;
        if (remaining === 0) setImages([...images, ...next.filter((src): src is string => typeof src === "string")]);
      };
      reader.onerror = () => {
        remaining -= 1;
        if (remaining === 0) setImages([...images, ...next.filter((src): src is string => typeof src === "string")]);
      };
      reader.readAsDataURL(file);
    });
  }

  return (
    <div className="space-y-4 border-t py-4">
      <div className="flex items-center justify-between">
        <h3 className="font-ui text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground">
          상세 페이지 양식
        </h3>
        {!productInfoTitle && <div className="w-32">
          <Select value={template} onValueChange={(v) => setTemplate(v as "blend" | "single")}>
            <SelectTrigger className="h-8 text-xs" aria-label="상세 페이지 양식" data-testid="select-detail-template">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="blend">블렌드 양식</SelectItem>
              <SelectItem value="single">싱글 오리진 양식</SelectItem>
            </SelectContent>
          </Select>
        </div>}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="product-detail-tagline" className="text-xs">한 줄 소개 (tagline)</Label>
        <Input id="product-detail-tagline"
          value={detail.tagline}
          onChange={(e) => setDetail("tagline", e.target.value)}
          placeholder={productInfoTitle ? "상품의 주요 특징을 입력하세요" : "예: 매일 마셔도 질리지 않는 균형감"}
          data-testid="input-detail-tagline"
        />
      </div>

      {productInfoTitle ? <div className="space-y-3">
        <h3 className="text-sm font-semibold">{productInfoTitle}</h3>
        {PRODUCT_SPEC_FIELDS.map(([key, label]) => <div key={key} className="space-y-1.5">
          <Label htmlFor={`detail-${key}`}>{label}</Label>
          <Textarea id={`detail-${key}`} value={detail[key]} onChange={e => setDetail(key, e.target.value)} placeholder={`${label}를 입력하세요 (선택)`} />
        </div>)}
      </div> : <>
      {template === "blend" ? (
        <BlendComposition value={detail.blendComponents} onChange={(v) => setDetail("blendComponents", v)} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-detail-country" className="text-xs">국가</Label>
              <Input id="product-detail-country"
                value={detail.country}
                onChange={(e) => setDetail("country", e.target.value)}
                placeholder="예: 에티오피아"
                data-testid="input-detail-country"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-detail-region" className="text-xs">지역</Label>
              <Input id="product-detail-region"
                value={detail.region}
                onChange={(e) => setDetail("region", e.target.value)}
                placeholder="예: 예가체프"
                data-testid="input-detail-region"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-detail-farm" className="text-xs">농장</Label>
              <Input id="product-detail-farm"
                value={detail.farm}
                onChange={(e) => setDetail("farm", e.target.value)}
                placeholder="예: 코케 워시드 스테이션"
                data-testid="input-detail-farm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-detail-farmer" className="text-xs">농부</Label>
              <Input id="product-detail-farmer"
                value={detail.farmer}
                onChange={(e) => setDetail("farmer", e.target.value)}
                placeholder="예: Thiago Family"
                data-testid="input-detail-farmer"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-detail-variety" className="text-xs">품종</Label>
              <Input id="product-detail-variety"
                value={detail.variety}
                onChange={(e) => setDetail("variety", e.target.value)}
                placeholder="예: Heirloom"
                data-testid="input-detail-variety"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-detail-process" className="text-xs">가공 방식</Label>
              <Input id="product-detail-process"
                value={detail.process}
                onChange={(e) => setDetail("process", e.target.value)}
                placeholder="예: 워시드 / 내추럴"
                data-testid="input-detail-process"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-detail-altitude" className="text-xs">고도</Label>
              <Input id="product-detail-altitude"
                value={detail.altitude}
                onChange={(e) => setDetail("altitude", e.target.value)}
                placeholder="예: 1,800 ~ 2,100m"
                data-testid="input-detail-altitude"
              />
            </div>
          </div>
        </>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="product-detail-flavorNotes" className="text-xs">향미 노트</Label>
        <Input id="product-detail-flavorNotes"
          value={detail.flavorNotes}
          onChange={(e) => setDetail("flavorNotes", e.target.value)}
          placeholder="예: 블루베리, 자스민, 다크 초콜릿"
          data-testid="input-detail-flavor-notes"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="product-detail-roastLevel" className="text-xs">로스팅 레벨</Label>
        <Input id="product-detail-roastLevel"
          value={detail.roastLevel}
          onChange={(e) => setDetail("roastLevel", e.target.value)}
          placeholder="예: 미디엄 라이트"
          data-testid="input-detail-roast-level"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="product-detail-originProcess" className="text-xs">원산지 · 가공</Label>
        <Input id="product-detail-originProcess"
          value={detail.originProcess}
          onChange={(e) => setDetail("originProcess", e.target.value)}
          placeholder="예: 콜롬비아 우일라 / 워시드"
          data-testid="input-detail-origin-process"
        />
      </div>

      {/* 권장 레시피 — 에스프레소 / 필터 중 택1 (없음이면 표시 안 함) */}
      <div className="space-y-3 border-t py-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">권장 레시피</span>
          <div className="w-32">
            <Select value={detail.recipeType || "none"} onValueChange={(v) => setDetail("recipeType", v === "none" ? "" : v)}>
              <SelectTrigger className="h-8 text-xs" aria-label="권장 레시피 종류" data-testid="select-recipe-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">없음</SelectItem>
                <SelectItem value="espresso">에스프레소</SelectItem>
                <SelectItem value="filter">필터</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {detail.recipeType === "espresso" && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="product-detail-espBasket" className="text-[11px]">포터필터 바스켓</Label>
              <Input id="product-detail-espBasket" value={detail.espBasket} onChange={(e) => setDetail("espBasket", e.target.value)} placeholder="예: VST 18g" data-testid="input-esp-basket" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-espTemp" className="text-[11px]">Temperature</Label>
              <Input id="product-detail-espTemp" value={detail.espTemp} onChange={(e) => setDetail("espTemp", e.target.value)} placeholder="예: 93℃" data-testid="input-esp-temp" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-espDose" className="text-[11px]">Dose</Label>
              <Input id="product-detail-espDose" value={detail.espDose} onChange={(e) => setDetail("espDose", e.target.value)} placeholder="예: 18g" data-testid="input-esp-dose" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-espYield" className="text-[11px]">Yield</Label>
              <Input id="product-detail-espYield" value={detail.espYield} onChange={(e) => setDetail("espYield", e.target.value)} placeholder="예: 36g" data-testid="input-esp-yield" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-espTime" className="text-[11px]">Time</Label>
              <Input id="product-detail-espTime" value={detail.espTime} onChange={(e) => setDetail("espTime", e.target.value)} placeholder="예: 28초" data-testid="input-esp-time" />
            </div>
          </div>
        )}

        {detail.recipeType === "filter" && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="product-detail-filDripper" className="text-[11px]">Dripper</Label>
              <Input id="product-detail-filDripper" value={detail.filDripper} onChange={(e) => setDetail("filDripper", e.target.value)} placeholder="예: 하리오 V60" data-testid="input-fil-dripper" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-filPaper" className="text-[11px]">필터 (종이필터)</Label>
              <Input id="product-detail-filPaper" value={detail.filPaper} onChange={(e) => setDetail("filPaper", e.target.value)} placeholder="예: V60 전용지" data-testid="input-fil-paper" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-filDose" className="text-[11px]">Dose</Label>
              <Input id="product-detail-filDose" value={detail.filDose} onChange={(e) => setDetail("filDose", e.target.value)} placeholder="예: 20g" data-testid="input-fil-dose" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-filGrind" className="text-[11px]">Ground Size (EK43 기준)</Label>
              <Input id="product-detail-filGrind" value={detail.filGrind} onChange={(e) => setDetail("filGrind", e.target.value)} placeholder="예: 9.0" data-testid="input-fil-grind" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-filWater" className="text-[11px]">Water</Label>
              <Input id="product-detail-filWater" value={detail.filWater} onChange={(e) => setDetail("filWater", e.target.value)} placeholder="예: 320g" data-testid="input-fil-water" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-filTemp" className="text-[11px]">Temperature</Label>
              <Input id="product-detail-filTemp" value={detail.filTemp} onChange={(e) => setDetail("filTemp", e.target.value)} placeholder="예: 92℃" data-testid="input-fil-temp" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="product-detail-filTime" className="text-[11px]">Time</Label>
              <Input id="product-detail-filTime" value={detail.filTime} onChange={(e) => setDetail("filTime", e.target.value)} placeholder="예: 2:30" data-testid="input-fil-time" />
            </div>
          </div>
        )}

        {!detail.recipeType && (
          <p className="text-[11px] text-muted-foreground">레시피 유형을 선택하면 입력란이 표시됩니다.</p>
        )}
      </div>

      </>}
      {/* 대표 사진은 상세 이미지와 별도로 저장합니다. */}
      <div id="product-photos" tabIndex={-1} className="space-y-2 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">대표 썸네일</h3>
        <p className="text-[11px] text-muted-foreground">상품 이름 아래 대표 사진으로 표시됩니다. 등록하지 않으면 첫 번째 상세 이미지가 사용됩니다.</p>
        {thumbnail && <div className="h-32 w-40 border border-border bg-background"><img src={thumbnail} alt="대표 썸네일 미리보기" className="h-full w-full object-contain" /></div>}
        <div className="flex gap-2"><Button type="button" variant="outline" size="sm" onClick={() => thumbnailRef.current?.click()} data-testid="button-add-product-thumbnail">{thumbnail ? '썸네일 변경' : '썸네일 추가'}</Button>
          {thumbnail && <Button type="button" variant="ghost" size="sm" onClick={() => setThumbnail('')}>삭제</Button>}
        </div>
        <input ref={thumbnailRef} type="file" accept="image/*" className="hidden" aria-label="대표 썸네일 파일" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (!file) return;
          if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) { toast({ title: '이미지를 확인해 주세요', description: '5MB 이하 이미지 파일을 선택해 주세요.', variant: 'destructive' }); return; }
          const reader = new FileReader();
          reader.onload = () => { if (typeof reader.result === 'string') setThumbnail(reader.result); };
          reader.onerror = () => toast({ title: '이미지를 불러오지 못했습니다', variant: 'destructive' });
          reader.readAsDataURL(file);
        }} />
      </div>
      {/* 상세 이미지 업로더 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">상세 이미지</h3>
          <span className="text-[11px] text-muted-foreground">{images.length} / 10장 (각 5MB 이하)</span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileRef.current?.click()}
          data-testid="button-add-product-image"
        >
          <ImagePlus className="mr-1.5 h-3.5 w-3.5" />
          사진 추가
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {images.length > 0 && (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {images.map((src, i) => (
              <div key={i} className="relative aspect-square overflow-hidden border border-border">
                <img src={src} alt="" className="h-full w-full object-contain" />
                <button
                  type="button"
                  onClick={() => setImages(images.filter((_, idx) => idx !== i))}
                  className="absolute right-1 top-1 rounded-full bg-background/90 p-0.5 text-foreground shadow"
                  aria-label={`상세 이미지 ${i+1} 제거`}
                >
                  <X className="h-3 w-3" />
                </button>

              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">
          상세 이미지는 추가한 순서대로 원본 비율로 표시됩니다. 순서를 바꾸려면 삭제 후 다시 추가해 주세요.
        </p>
      </div>
    </div>
  );
}
