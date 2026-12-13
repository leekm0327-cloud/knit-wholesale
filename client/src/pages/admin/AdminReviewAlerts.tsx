import { OnlineHeading, OnlineError, localTime } from "@/components/orders/OnlineOrderView";
import { ArrowUpRight } from "lucide-react";
import {useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {AdminLayout} from '@/components/AdminLayout';
import {Button} from '@/components/ui/button';
import {useAuth} from '@/lib/auth';
import {apiRequest} from '@/lib/queryClient';
import {useReviewAlert,reviewKey} from '@/hooks/use-review-alert';
export default function AdminReviewAlerts(){
 const query=useReviewAlert(),cache=useQueryClient(),{user}=useAuth();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const data=query.data,ready=data?.state==='ready'&&!query.isError;
 const oauthError=new URLSearchParams(window.location.search).get('cafe24_connection_error');
 async function connect(){setBusy(true);setError('');try{const r=await apiRequest('POST','/api/admin/cafe24/connect',{reviews:true});window.location.assign((await r.json()).url);}catch(e){setError(e instanceof Error?e.message:'연결을 시작하지 못했습니다.');setBusy(false);}}
 async function acknowledge(){if(!data)return;setBusy(true);setError('');try{const r=await apiRequest('POST','/api/admin/cafe24/reviews/acknowledge',{through:data.through});cache.setQueryData(reviewKey,await r.json());}catch(e){setError(e instanceof Error?e.message:'확인 표시를 저장하지 못했습니다.');}finally{setBusy(false);}}
 function jump(id: string) {
   const section = document.getElementById(id);
   section?.focus({ preventScroll: true });
   section?.scrollIntoView({ block: "start" });
 }
 return <AdminLayout><div className="erp-page online-page on-reviews work-list">
   <OnlineHeading channel="Reviews" title="새 리뷰" busy={query.isFetching || busy} refresh={() => void query.refetch()} />
   {(error || oauthError) && <OnlineError message={error || "리뷰 조회 연결이 완료되지 않았습니다. 개발자센터 권한을 확인해 주세요."} />}
   <div className="work-channels" role="group" aria-label="리뷰 바로가기">
     <button type="button" onClick={() => jump("reviews-cafe")}>자사몰</button>
     <button type="button" onClick={() => jump("reviews-naver")}>스마트스토어</button>
   </div>
   <section className="on-review" id="reviews-cafe" tabIndex={-1}>
     <div className="on-review-name"><h2>자사몰</h2><span>카페24</span></div>
     {query.isPending && <p role="status">리뷰 연결을 확인하고 있습니다.</p>}
     {query.isError && <OnlineError message={"리뷰 수를 확인하지 못했습니다. " + query.error.message} retry={() => void query.refetch()} />}
     {ready && <>
       <div className="on-review-summary">
         <p role="status" data-action={data.unread > 0}>
           {data.unread > 0 ? <>미확인 <strong>{data.unread}</strong>건</> : "미확인 리뷰가 없습니다."}
         </p>
         <p className="on-note">마지막 조회 {data.checkedAt ? localTime(data.checkedAt, true) : "—"}</p>
       </div>
       <div className="on-review-actions">
         <Button asChild><a href="https://knitcoffee00.cafe24.com/board/product/list.html?board_no=4"
           target="_blank" rel="noopener noreferrer">리뷰 게시판 보기 <ArrowUpRight /></a></Button>
         {data.unread > 0 && <Button variant="outline" disabled={busy || query.isFetching} onClick={acknowledge}>
           {busy ? "저장 중…" : data.unread + "건 확인 처리"}
         </Button>}
       </div>
       {data.unread > 0 && <p className="on-note">모든 관리자의 미확인 건수가 함께 바뀝니다. 리뷰 원문은 유지됩니다.</p>}
       <details className="on-review-help">
         <summary>새 리뷰 집계 기준</summary>
         <p>관리자 화면을 열어 두면 1분마다 새 리뷰를 확인합니다. 처음 연결하기 전에 작성된 리뷰는 제외됩니다.</p>
       </details>
     </>}
     {data && !query.isError && data.state !== "ready" && <>
       <p data-alert="true">{data.message || "리뷰 조회 연결을 확인해 주세요."}</p>
       {(user as any)?.adminRole === "owner" ? <Button disabled={busy} onClick={connect}>리뷰 조회 연결</Button>
         : <p>대표 관리자에게 리뷰 조회 연결을 요청해 주세요.</p>}
       <p className="on-note">게시판 읽기 권한만 추가합니다. 답글은 카페24에서 작성해 주세요.</p>
     </>}
   </section>
   <section className="on-review" id="reviews-naver" tabIndex={-1}>
     <div className="on-review-name"><h2>스마트스토어</h2><span>네이버</span></div>
     <p>판매자센터에서 직접 확인</p>
     <p className="on-note">현재 연결된 네이버 서비스는 새 리뷰 알림을 지원하지 않습니다.</p>
     <div className="on-review-actions">
       <Button asChild variant="outline"><a href="https://sell.smartstore.naver.com/#/review/search"
         target="_blank" rel="noopener noreferrer">스마트스토어 리뷰 보기 <ArrowUpRight /></a></Button>
     </div>
   </section>
 </div></AdminLayout>;
}
