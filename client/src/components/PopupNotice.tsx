// 거래처가 로그인했을 때 화면 가운데 띄우는 안내.
// '오늘 하루 보지 않기'를 누르면 그날은 다시 뜨지 않고, 그냥 닫으면 다음 로그인 때 또 뜬다.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useAuth } from "@/lib/auth";
import type { PopupNotice } from "@shared/schema";
import { X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";

const KEY = "knit.popupNotice.hidden.v1";

function today(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** { [공지id]: "YYYY-MM-DD" } — 그날 하루 숨긴 기록 */
function readHidden(): Record<string, string> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function hideToday(id: number) {
  try {
    const map = readHidden();
    map[String(id)] = today();
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* 저장에 실패해도 닫히기는 한다 */
  }
}

export function PopupNoticeLayer() {
  const { user } = useAuth();
  const [location] = useLocation();
  const [closed, setClosed] = useState<number[]>([]);

  const { data } = useQuery<PopupNotice[]>({
    queryKey: ["/api/popup-notices/active"],
    enabled: !!user && user.role !== "roastery",
    staleTime: 5 * 60 * 1000,
  });

  // 로그인 계정이 바뀌면 닫은 기록을 초기화한다
  useEffect(() => {
    setClosed([]);
  }, [user?.id]);

  // 관리 화면에서는 띄우지 않는다. 작업 중에 가리기만 하기 때문.
  // 대신 주문 사이트 쪽에서는 대표님도 거래처와 똑같이 보이게 해서 직접 확인할 수 있게 한다.
  if (!user || user.role === "roastery" || location.startsWith("/admin")) return null;

  const hidden = readHidden();
  const t = today();
  const list = (data ?? []).filter((n) => !closed.includes(n.id) && hidden[String(n.id)] !== t);
  const notice = list[0];
  if (!notice) return null;

  return (
    <PopupNoticeCard
      key={notice.id}
      remaining={list.length - 1}
      notice={notice}
      onClose={() => setClosed((c) => [...c, notice.id])}
      onHideToday={() => {
        hideToday(notice.id);
        setClosed((c) => [...c, notice.id]);
      }}
    />
  );
}

/** 실제로 보이는 모양 — 관리자 미리보기에서도 같은 것을 쓴다 */
export function PopupNoticeCard({
  notice,
  onClose,
  onHideToday,
  remaining = 0,
}: {
  remaining?: number;
  notice: Pick<PopupNotice, "id" | "title" | "body" | "orderUntil" | "orderResume" | "deliveryNote"> & { imageUrl?: string };
  onClose: () => void;
  onHideToday?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = [
    { label: "주문 마감", value: notice.orderUntil },
    { label: "주문 재개", value: notice.orderResume },
    { label: "배송 안내", value: notice.deliveryNote },
  ].filter((r) => r.value.trim().length > 0);

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/40" />
        <Dialog.Content
          className={`knit-notice fixed left-1/2 top-1/2 z-[61] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden bg-background ${notice.imageUrl ? "max-w-2xl" : "max-w-md"}`}
          data-testid="popup-notice"
          onOpenAutoFocus={event => {
            event.preventDefault();
            heading.current?.focus({ preventScroll: true });
          }}
          onPointerDownOutside={event => event.preventDefault()}
        >
          <div className="knit-notice-heading">
            <span>공지사항</span>
            <button type="button" onClick={onClose} aria-label="닫기" data-testid="button-close-popup">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <Dialog.Description className="sr-only">긴 공지 내용은 아래로 내려 볼 수 있습니다.</Dialog.Description>
          <div className="knit-notice-body" tabIndex={0} data-testid="popup-notice-content">
            <Dialog.Title ref={heading} tabIndex={-1}>{notice.title}</Dialog.Title>
            {notice.imageUrl && <img src={notice.imageUrl} alt={notice.title} data-testid="popup-notice-image" />}
            {rows.length > 0 && (
              <dl>
                {rows.map(row => (
                  <div key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {notice.body.trim() && <p>{notice.body}</p>}
          </div>
          <div className="knit-notice-actions">
            <button type="button" onClick={onHideToday ?? onClose} data-testid="button-hide-today">
              오늘 하루 보지 않기
            </button>
            <button type="button" onClick={onClose} data-testid="button-confirm-popup">
              {remaining ? `다음 공지 (${remaining})` : "확인"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
