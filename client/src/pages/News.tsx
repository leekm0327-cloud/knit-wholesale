import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { PartnerSupport, SupportError, SupportSearch } from "@/components/PartnerSupport";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtDate } from "@/lib/format";

type NewsSummary = {
  id: number;
  title: string;
  coverImage: string;
  pinned: number;
  publishedAt: number;
};

export default function News() {
  const [query, setQuery] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const { data: list, isLoading, isError, isFetching, refetch } = useQuery<NewsSummary[]>({ queryKey: ["/api/news"] });

  const visible = (list ?? []).filter(n =>
    (!pinnedOnly || n.pinned === 1) && n.title.toLowerCase().includes(query.trim().toLowerCase())
  );
  return (
    <PartnerSupport page="news" title="니트커피 소식">
        <div className="news-tools">
          <div role="group" aria-label="소식 분류">
            <button type="button" aria-pressed={!pinnedOnly} onClick={() => setPinnedOnly(false)}>전체 소식</button>
            <button type="button" aria-pressed={pinnedOnly} onClick={() => setPinnedOnly(true)}>주요 소식</button>
          </div>
          <SupportSearch label="소식 제목 검색" query={query} onQuery={setQuery} count={visible.length} />
        </div>
        {isError ? (
          <SupportError label="소식을 불러오지 못했습니다." retry={() => refetch()} busy={isFetching} />
        ) : isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-56 w-full" />
            ))}
          </div>
        ) : !visible.length ? (
          <div className="py-24 text-center text-sm text-muted-foreground" data-testid="text-news-empty">
            {query.trim() || pinnedOnly ? (
              <>조건에 맞는 소식이 없습니다.<button type="button" onClick={() => { setQuery(""); setPinnedOnly(false); }}>전체 보기</button></>
            ) : "아직 등록된 소식이 없습니다."}
          </div>
        ) : (
          <div className="support-stories">
            {visible.map(n => (
              <Link key={n.id} href={`/news/${n.id}`} data-testid={`card-news-${n.id}`}>
                {n.coverImage && <img src={n.coverImage} alt="" loading="lazy" />}
                <div>
                  <p>{n.pinned === 1 && <strong>주요 소식</strong>}{n.publishedAt ? fmtDate(n.publishedAt).split(" ")[0] : ""}</p>
                  <h2>{n.title}</h2>
                </div>
                <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        )}
    </PartnerSupport>
  );
}
