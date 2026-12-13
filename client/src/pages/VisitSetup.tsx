import { PartnerLinks } from "@/components/PartnerFind";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { PartnerSupport } from "@/components/PartnerSupport";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import { VISIT_PURPOSES, VISIT_PURPOSE_LABELS } from "@shared/schema";
import { Loader2, CheckCircle2, MapPin } from "lucide-react";

type Me = { businessName?: string; managerName?: string; phone?: string };

export default function VisitSetup() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { data: me } = useQuery<Me>({ queryKey: ["/api/auth/me"] });

  const [purpose, setPurpose] = useState<(typeof VISIT_PURPOSES)[number]>("open");
  const [date1, setDate1] = useState("");
  const [date2, setDate2] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (done) doneHeading.current?.focus(); }, [done]);
  const dates = [date1, date2].filter(Boolean).join(" · ") || "담당자와 협의";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await apiRequest("POST", "/api/visit-request", {
        purpose,
        preferredDate1: date1,
        preferredDate2: date2,
        phone,
        message,
      });
      setDone(true);
    } catch (err: any) {
      toast({ title: "신청 실패", description: errMsg(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <PartnerSupport page="visit" title="방문 커피 세팅 신청"
      description="니트커피가 매장을 방문해 에스프레소 추출과 그라인더 세팅을 함께 점검합니다.">
        {done ? (
          <section className="flex flex-col items-center gap-4 border-t border-border py-10 text-center" data-testid="card-visit-done">
            <CheckCircle2 className="h-12 w-12 text-teal-600" />
            <h2 ref={doneHeading} tabIndex={-1} className="font-display text-xl font-semibold text-foreground">신청이 접수되었습니다</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {VISIT_PURPOSE_LABELS[purpose]} · 희망일 {dates}<br />
              담당자가 일정을 조율한 뒤 연락드리겠습니다.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => navigate("/catalog")} data-testid="button-go-catalog">카탈로그로</Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setPurpose("open"); setDate1(""); setDate2(""); setPhone(""); setMessage(""); setDone(false);
                }}
              >
                추가 신청하기
              </Button>
            </div>
          </section>
        ) : (
          <div className="visit-grid">
            <aside className="visit-guide">
              <h2><MapPin size={18} aria-hidden="true" /> 방문 안내</h2>
              <p>첫 방문 세팅은 <strong>무료</strong>입니다. 거리가 먼 지역은 출장비를 별도로 협의할 수 있습니다.</p>
              <p>희망일을 알려주시면 담당자가 연락드려 일정을 확정합니다.</p>
              <PartnerLinks label="방문 신청 바로가기" links={[
                ["visit-date1", "희망일"], ["visit-phone", "연락처"], ["visit-message", "요청사항"],
              ]} />
            </aside>
            <form onSubmit={submit} className="space-y-6">
              {/* 신청 거래처 (읽기 전용 안내) */}
              {me?.businessName && (
                <div className="visit-shop">
                  <span className="text-muted-foreground">신청 거래처</span>{" "}
                  <span className="font-semibold text-foreground">{me.businessName}</span>
                  {me.managerName ? <span className="text-muted-foreground"> · {me.managerName}</span> : null}
                </div>
              )}

              {/* 방문 목적 */}
              <div className="space-y-2">
                <p id="visit-reason">방문 목적</p>
                <div className="visit-reasons" role="group" aria-labelledby="visit-reason">
                  {VISIT_PURPOSES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPurpose(p)}
                      data-testid={`purpose-${p}`}
                      aria-pressed={purpose === p}
                    >
                      {VISIT_PURPOSE_LABELS[p]}
                    </button>
                  ))}
                </div>
              </div>

              {/* 방문 희망일 */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="visit-date1" className="text-xs">방문 희망일 (1지망)</Label>
                  <Input id="visit-date1" type="date" value={date1} onChange={(e) => setDate1(e.target.value)} data-testid="input-visit-date1" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="visit-date2" className="text-xs">방문 희망일 (2지망)</Label>
                  <Input id="visit-date2" type="date" value={date2} onChange={(e) => setDate2(e.target.value)} data-testid="input-visit-date2" />
                </div>
              </div>

              {/* 연락처 */}
              <div className="space-y-1.5">
                <Label htmlFor="visit-phone" className="text-xs">연락처</Label>
                <Input
                  id="visit-phone" type="tel" autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={me?.phone ? `${me.phone} (계정 등록 번호)` : "예: 010-1234-5678"}
                  data-testid="input-visit-phone"
                />
                <p className="text-[11px] text-muted-foreground">비워두면 계정에 등록된 연락처로 연락드립니다.</p>
              </div>

              {/* 요청사항 */}
              <div className="space-y-1.5">
                <Label htmlFor="visit-message" className="text-xs">요청사항</Label>
                <Textarea
                  id="visit-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  placeholder="현재 장비(머신·그라인더) 상황, 원하시는 세팅 방향, 특이사항 등을 자유롭게 적어 주세요."
                  data-testid="textarea-visit-message"
                />
              </div>

              <dl className="visit-summary" aria-live="polite">
                <div><dt>방문 목적</dt><dd>{VISIT_PURPOSE_LABELS[purpose]}</dd></div>
                <div><dt>희망일</dt><dd>{dates}</dd></div>
              </dl>
              <Button type="submit" className="w-full" size="lg" disabled={loading} data-testid="button-submit-visit">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                방문 세팅 신청하기
              </Button>
            </form>
          </div>
        )}
    </PartnerSupport>
  );
}
