import { goToPartnerItem } from "@/components/PartnerFind";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { PartnerSupport, SupportError } from "@/components/PartnerSupport";
import { missingDocument } from "@/lib/documentData";
import { fmtDate } from "@/lib/format";
import { ArrowLeft } from "lucide-react";

type NewsBlock =
  | { type: "paragraph"; text: string }
  | { type: "image"; src: string };

type NewsDetailData = {
  id: number;
  title: string;
  coverImage: string;
  blocks: NewsBlock[];
  publishedAt: number;
  viewCount: number;
};

export default function NewsDetail() {
  const params = useParams();
  const id = Number(params.id);
  const { data, error, isLoading, isError, isFetching, refetch } = useQuery<NewsDetailData>({
    queryKey: [`/api/news/${id}`],
    enabled: Number.isFinite(id),
  });

  return (
    <PartnerSupport page="story">
        <Link href="/news" className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground" data-testid="link-news-back">
          <ArrowLeft className="h-3.5 w-3.5" /> 소식 목록
        </Link>

        {isLoading ? (
          <p className="support-status" role="status">소식 내용을 불러오고 있습니다.</p>
        ) : isError && !missingDocument(error) ? (
          <SupportError label="소식을 불러오지 못했습니다." retry={() => refetch()} busy={isFetching} />
        ) : !data || isError ? (
          <p className="support-status" role="status" data-testid="text-news-notfound">
            소식을 찾을 수 없습니다. 소식 목록에서 다른 글을 선택해 주세요.
          </p>
        ) : (
          <article>
            <header className="story-heading">
              {data.publishedAt ? <time>{fmtDate(data.publishedAt)}</time> : null}
              <h1 id="news-start" tabIndex={-1} data-testid="text-news-title">{data.title}</h1>
            </header>

            {data.coverImage && <img src={data.coverImage} alt="" className="mt-6 w-full object-cover" />}
            <div className="mt-8 space-y-5">
              {data.blocks.map((b, i) =>
                b.type === "paragraph" ? (
                  <p key={i} className="whitespace-pre-wrap text-[15px] leading-8 text-foreground">
                    {b.text}
                  </p>
                ) : (
                  <img key={i} src={b.src} alt="" loading="lazy" className="max-w-full" />
                ),
              )}
            </div>
            <footer>
              <Link href="/news">← 소식 목록</Link>
              <button type="button" className="partner-top-link" onClick={() => goToPartnerItem("news-start")}>맨 위로 ↑</button>
              <Link href="/chat">1:1 문의 →</Link>
            </footer>
          </article>
        )}
    </PartnerSupport>
  );
}
