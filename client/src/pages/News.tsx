import { partnerSearch } from "@/components/PartnerFind";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { PartnerSupport, SupportError, SupportSearch } from "@/components/PartnerSupport";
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

  const match = partnerSearch(query);
  const visible = (list ?? []).filter(n =>
    (!pinnedOnly || n.pinned === 1) && match([n.title, n.publishedAt ? fmtDate(n.publishedAt).split(" ")[0] : ""])
  );
  return (
    <PartnerSupport page="news" title="니트커피 소식">
        <div className="news-tools">
          <div role="group" aria-label="소식 분류">
            <button type="button" aria-pressed={!pinnedOnly} onClick={() => setPinnedOnly(false)}>전체 소식{list && <span> {list.length}</span>}</button>
            <button type="button" aria-pressed={pinnedOnly} onClick={() => setPinnedOnly(true)}>주요 소식{list && <span> {list.filter(n => n.pinned === 1).length}</span>}</button>
          </div>
          <SupportSearch label={pinnedOnly ? "주요 소식 제목·날짜 검색" : "소식 제목·날짜 검색"} query={query} onQuery={setQuery} count={list ? visible.length : undefined} />
        </div>
        {isError ? (
          <SupportError label="소식을 불러오지 못했습니다." retry={() => refetch()} busy={isFetching} />
        ) : isLoading ? (
          <p className="support-status" role="status">소식을 불러오고 있습니다.</p>
        ) : !visible.length ? (
          <div className="support-status" role="status" data-testid="text-news-empty">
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
