import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { PartnerSupport, SupportError } from "@/components/PartnerSupport";
import { Skeleton } from "@/components/ui/skeleton";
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
  const { data, isLoading, isError, isFetching, refetch } = useQuery<NewsDetailData>({
    queryKey: [`/api/news/${id}`],
    enabled: Number.isFinite(id),
  });

  return (
    <PartnerSupport page="story">
        <Link href="/news" className="mb-6 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground" data-testid="link-news-back">
          <ArrowLeft className="h-3.5 w-3.5" /> 소식 목록
        </Link>

        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="aspect-[3/2] w-full" />
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : isError || !data ? (
          <div className="py-24 text-center text-sm text-muted-foreground" data-testid="text-news-notfound">
            {isError && Number.isFinite(id)
              ? <SupportError label="소식을 불러오지 못했습니다." retry={() => refetch()} busy={isFetching} />
              : "소식을 찾을 수 없습니다."}
          </div>
        ) : (
          <article>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground" data-testid="text-news-title">
              {data.title}
            </h1>
            {data.publishedAt ? (
              <p className="mt-2 text-xs text-muted-foreground">{fmtDate(data.publishedAt)}</p>
            ) : null}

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
              <Link href="/chat">1:1 문의 →</Link>
            </footer>
          </article>
        )}
    </PartnerSupport>
  );
}
