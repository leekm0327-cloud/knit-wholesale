import { partnerSearch } from "@/components/PartnerFind";
import { Link } from "wouter";
import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { PartnerSupport, SupportError, SupportSearch } from "@/components/PartnerSupport";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { missingDocument } from "@/lib/documentData";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { fmtDateTime } from "@/lib/format";
import type { PostWithMeta, Post, Comment } from "@shared/schema";
import { Pin, MessageCircle, Eye, ImagePlus, X, Trash2 } from "lucide-react";

const TABS = [
  { key: "notice", label: "공지" },
  { key: "inquiry", label: "문의" },
  { key: "free", label: "자유" },
] as const;

type TabKey = typeof TABS[number]["key"];

export default function Board() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useState<TabKey>("notice");
  const [search, setSearch] = useState("");
  const [writeOpen, setWriteOpen] = useState(false);
  const [activePostId, setActivePostId] = useState<number | null>(null);

  const { data: posts, isLoading, isError, isFetching, refetch } = useQuery<PostWithMeta[]>({
    queryKey: [`/api/posts?category=${tab}`],
  });

  const term = search.trim().toLowerCase();
  const match = partnerSearch(term);
  const results = (posts ?? []).filter(p =>
    match([p.title, p.authorBusinessName, p.authorManagerName, fmtDateTime(p.createdAt)]));

  // 공지 탭은 관리자만 작성 가능
  const canWrite = tab === "notice" ? isAdmin : !!user;

  return (
    <PartnerSupport page="board" title="거래처 게시판"
      description={<>문의 글은 작성한 거래처와 니트커피만 볼 수 있습니다. 자유 글과 댓글은 다른 거래처에도 보입니다. 주문·결제 관련 내용은 <Link href="/chat">1:1 문의</Link>로 보내 주세요.</>}>
        {/* 탭 */}
        <div className="support-board-tabs">
          <div className="flex gap-6">
            {TABS.map((t) => (
              <button
                key={t.key}
                aria-pressed={tab === t.key}
                onClick={() => { setTab(t.key); setSearch(""); }}
                data-testid={`tab-${t.key}`}
                className={`relative py-3 font-ui text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                  tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {canWrite ? (
            <Button
              size="sm"
              onClick={() => setWriteOpen(true)}
              data-testid="button-write-post"
            >
              {tab === "inquiry" ? "문의하기" : "글쓰기"}
            </Button>
          ) : (
            <div className="py-3 text-[11px] text-muted-foreground">
              {tab === "notice" ? "공지는 관리자만 등록할 수 있습니다." : ""}
            </div>
          )}
        </div>

        {/* 글 목록 */}
        <SupportSearch label="제목·작성자·날짜 검색" query={search} onQuery={setSearch} count={posts ? results.length : undefined} />
        {isError ? (
          <SupportError label="게시글을 불러오지 못했습니다." retry={() => refetch()} busy={isFetching} />
        ) : isLoading ? (
          <p className="support-status" role="status">게시글을 불러오고 있습니다.</p>
        ) : !results.length ? (
          <div className="support-status" role="status">
            {term ? "검색 결과가 없습니다. 다른 단어를 입력해 주세요." : "아직 등록된 글이 없습니다."}
          </div>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {results.map((p) => (
              <PostRow key={p.id} post={p} onOpen={() => setActivePostId(p.id)} />
            ))}
          </ul>
        )}


      {/* 작성 다이얼로그 */}
      {writeOpen && (
        <WriteDialog
          category={tab}
          isAdmin={isAdmin}
          onClose={() => setWriteOpen(false)}
        />
      )}

      {/* 상세 다이얼로그 */}
      {activePostId !== null && (
        <PostDetailDialog
          postId={activePostId}
          isAdmin={isAdmin}
          currentUserId={user?.id ?? null}
          onClose={() => setActivePostId(null)}
        />
      )}
    </PartnerSupport>
  );
}

function PostFlags({ post }: { post: Pick<Post, "pinned" | "isAdmin"> }) {
  if (post.pinned !== 1 && post.isAdmin !== 1) return null;
  return (
    <span className="post-flags">
      {post.pinned === 1 && <span><Pin size={13} aria-hidden="true" />고정</span>}
      {post.isAdmin === 1 && <span>관리자</span>}
    </span>
  );
}

function PostRow({ post, onOpen }: { post: PostWithMeta; onOpen: () => void }) {
  return (
    <li className="support-post">
      <button type="button" onClick={onOpen} data-testid={`row-post-${post.id}`}>
        <PostFlags post={post} />
        <span className="post-title" data-testid={`text-title-${post.id}`}>{post.title}</span>
        <span className="post-meta">
          <span>{post.authorBusinessName} · {post.authorManagerName}</span>
          <span>{fmtDateTime(post.createdAt)}</span>
          <span><Eye size={14} aria-hidden="true" /><span className="sr-only">조회 </span>{post.viewCount}</span>
          {post.commentCount > 0 && (
            <span><MessageCircle size={14} aria-hidden="true" /><span className="sr-only">댓글 </span>{post.commentCount}</span>
          )}
        </span>
      </button>
    </li>
  );
}

function ImagePickerButton({ images, setImages }: { images: string[]; setImages: (v: string[]) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  function handleFiles(files: FileList | null) {
    if (!files) return;
    const list = Array.from(files);
    if (images.length + list.length > 10) {
      toast({ title: "이미지는 최대 10장", description: "10장을 초과해 첨부할 수 없습니다.", variant: "destructive" });
      return;
    }
    const next: string[] = [...images];
    let remaining = list.length;
    list.forEach((file) => {
      if (file.size > 5 * 1024 * 1024) {
        toast({ title: "이미지 크기 초과", description: `${file.name}은 5MB를 초과합니다.`, variant: "destructive" });
        remaining -= 1;
        if (remaining === 0) setImages(next);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          next.push(reader.result);
        }
        remaining -= 1;
        if (remaining === 0) setImages(next);
      };
      reader.onerror = () => {
        remaining -= 1;
        if (remaining === 0) setImages(next);
      };
      reader.readAsDataURL(file);
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileRef.current?.click()}
          data-testid="button-add-image"
        >
          <ImagePlus className="mr-1.5 h-3.5 w-3.5" />
          사진 첨부
        </Button>
        <span className="text-[11px] text-muted-foreground">{images.length} / 10장 (각 5MB 이하)</span>
      </div>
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
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {images.map((src, i) => (
            <div key={i} className="min-w-0">
              <img src={src} alt={`첨부 ${i + 1}`} className="aspect-square w-full object-cover" />
              <button
                type="button"
                onClick={() => setImages(images.filter((_, idx) => idx !== i))}
                className="post-remove-image"
                aria-label={`첨부 ${i + 1} 제거`}
              >
                <X className="h-3 w-3" aria-hidden="true" /> 제거
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function WriteDialog({
  category,
  isAdmin,
  onClose,
}: {
  category: TabKey;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [pinned, setPinned] = useState(false);

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/posts", {
        category,
        title: title.trim(),
        body: body.trim(),
        images,
        pinned: pinned ? 1 : 0,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/posts?category=${category}`] });
      toast({ title: "게시글 등록", description: "게시글이 등록되었습니다." });
      onClose();
    },
    onError: (e: Error) => {
      toast({ title: "등록 실패", description: e.message, variant: "destructive" });
    },
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="support-dialog max-w-2xl">
        <DialogHeader>
          <DialogTitle>{TABS.find((t) => t.key === category)?.label} 글쓰기</DialogTitle>
          <DialogDescription className="text-xs">
            {category === "inquiry"
              ? "글과 사진은 니트커피만 볼 수 있습니다."
              : "다른 거래처에도 글과 사진이 공개됩니다. 연락처와 주문 정보는 제외해 주세요."} 사진은 최대 10장까지 첨부할 수 있습니다.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <label htmlFor="post-title" className="font-ui text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              제목 <span id="post-title-count">{title.length} / 200자</span>
            </label>
            <Input
              id="post-title"
              aria-describedby="post-title-count"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="제목을 입력해 주세요"
              maxLength={200}
              className="mt-1.5"
              data-testid="input-title"
            />
          </div>

          <div>
            <label htmlFor="post-body" className="font-ui text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              내용
            </label>
            <Textarea
              id="post-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="내용을 입력해 주세요"
              rows={10}
              className="mt-1.5"
              data-testid="textarea-body"
            />
          </div>

          <ImagePickerButton images={images} setImages={setImages} />

          {isAdmin && (
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                data-testid="checkbox-pinned"
              />
              상단 고정 (관리자 전용)
            </label>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            취소
          </Button>
          <Button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || !title.trim() || !body.trim()}
            data-testid="button-submit-post"
          >
            {mutation.isPending ? "등록 중…" : "등록"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PostDetailDialog({
  postId,
  isAdmin,
  currentUserId,
  onClose,
}: {
  postId: number;
  isAdmin: boolean;
  currentUserId: number | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [commentBody, setCommentBody] = useState("");

  const { data, error, isLoading, isError, isFetching, refetch } = useQuery<Post & { comments: Comment[] }>({
    queryKey: [`/api/posts/${postId}`],
  });

  const commentMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/posts/${postId}/comments`, { body: commentBody.trim() });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/posts/${postId}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/posts?category=${data?.category}`] });
      setCommentBody("");
    },
    onError: (e: Error) => {
      toast({ title: "댓글 등록 실패", description: e.message, variant: "destructive" });
    },
  });

  const deletePostMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/posts/${postId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/posts?category=${data?.category}`] });
      toast({ title: "게시글 삭제 완료" });
      onClose();
    },
    onError: (e: Error) => {
      toast({ title: "삭제 실패", description: e.message, variant: "destructive" });
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: async (commentId: number) => {
      await apiRequest("DELETE", `/api/comments/${commentId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/posts/${postId}`] });
    },
    onError: (e: Error) => {
      toast({ title: "댓글 삭제 실패", description: e.message, variant: "destructive" });
    },
  });

  const images = (() => {
    if (!data?.images) return [];
    try {
      const arr = JSON.parse(data.images);
      if (Array.isArray(arr)) return arr.filter((x): x is string => typeof x === "string");
    } catch {}
    return [];
  })();

  const canDeletePost = data && (isAdmin || data.authorId === currentUserId);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="support-dialog max-h-[90vh] max-w-3xl overflow-y-auto">
        {isError || (!isLoading && !data) ? (
          <>
            <DialogTitle>게시글</DialogTitle>
            {missingDocument(error) || !isError ? (
              <DialogDescription>게시글을 찾을 수 없습니다. 창을 닫고 다른 글을 선택해 주세요.</DialogDescription>
            ) : (
              <>
                <DialogDescription className="sr-only">게시글을 다시 불러올 수 있습니다.</DialogDescription>
                <SupportError label="게시글을 열 수 없습니다." retry={() => refetch()} busy={isFetching} />
              </>
            )}
          </>
        ) : isLoading || !data ? (
          <>
            <DialogTitle>게시글</DialogTitle>
            <DialogDescription className="support-status" role="status">내용을 불러오고 있습니다.</DialogDescription>
          </>
        ) : (
          <>
            <DialogHeader>
              <PostFlags post={data} />
              <DialogTitle className="text-left text-lg" data-testid="text-post-title">{data.title}</DialogTitle>
              <DialogDescription>
                {data.authorBusinessName} · {data.authorManagerName} · {fmtDateTime(data.createdAt)}
                {" · "}조회 {data.viewCount}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground" data-testid="text-post-body">
                {data.body}
              </p>

              {images.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {images.map((src, i) => (
                    <a key={i} href={src} target="_blank" rel="noopener noreferrer" className="block overflow-hidden">
                      <img src={src} alt={`첨부 ${i + 1}`} className="aspect-square w-full object-cover" />
                    </a>
                  ))}
                </div>
              )}

              {canDeletePost && (
                <div className="flex justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (confirm("이 게시글을 삭제할까요? 댓글도 함께 삭제됩니다.")) {
                        deletePostMutation.mutate();
                      }
                    }}
                    disabled={deletePostMutation.isPending}
                    data-testid="button-delete-post"
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    글 삭제
                  </Button>
                </div>
              )}

              {/* 댓글 */}
              <div className="border-t border-border pt-4">
                <h3 className="mb-3 text-sm font-semibold">
                  댓글 {data.comments.length}
                </h3>
                {data.comments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">첫 댓글을 남겨 보세요.</p>
                ) : (
                  <ul className="space-y-3">
                    {data.comments.map((c) => (
                      <li key={c.id} className="border-b border-border pb-3 last:border-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 text-sm">
                            <div className="post-meta">
                              {c.isAdmin === 1 && (
                                <strong>관리자</strong>
                              )}
                              <span className="font-semibold text-foreground">{c.authorBusinessName}</span>
                              <span className="text-muted-foreground">· {c.authorManagerName}</span>
                              <span className="text-muted-foreground">· {fmtDateTime(c.createdAt)}</span>
                            </div>
                            <p className="whitespace-pre-wrap leading-relaxed text-foreground">{c.body}</p>
                          </div>
                          {isAdmin && (
                            <button
                              onClick={() => {
                                if (confirm("이 댓글을 삭제할까요?")) deleteCommentMutation.mutate(c.id);
                              }}
                              className="shrink-0 text-muted-foreground hover:text-foreground"
                              aria-label="댓글 삭제"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 space-y-2">
                  <p id="public-comment-note" className="text-sm text-muted-foreground">{data.category === "inquiry" ? "댓글은 니트커피만 볼 수 있습니다." : "댓글은 다른 거래처에도 공개됩니다."}</p>
                  <Textarea
                    aria-describedby="public-comment-note"
                    aria-label="댓글 내용"
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="댓글을 입력해 주세요 (5,000자 이내)"
                    rows={3}
                    data-testid="textarea-comment"
                  />
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      onClick={() => commentMutation.mutate()}
                      disabled={commentMutation.isPending || !commentBody.trim()}
                      data-testid="button-submit-comment"
                    >
                      {commentMutation.isPending ? "등록 중…" : "댓글 등록"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
