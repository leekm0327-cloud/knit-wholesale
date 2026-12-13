import { orderRows, ReviewTools, ReviewSelect } from "./FinanceReview";
import { matchesSearch } from "@/lib/record-search";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/queryClient";
import { won } from "@/lib/format";
import type { FinancialCashReference, FinancialCashReferenceRow } from "@shared/financial-cash-reference";

const treatmentLabels: Record<string,string> = {
  none: "사업 손익 제외", nonop: "사업 장부: 영업외비용",
  sga: "사업 장부: 판매관리비", cogs: "사업 장부: 매출원가",
};

function RecordList({title,note,entries,showTotal=true}:{
  title:string;note:string;entries:FinancialCashReferenceRow[];showTotal?:boolean;
}) {
  const [term,setTerm] = useState("");
  const [order,setOrder] = useState("default");
  const visible = orderRows(entries.filter(r=>matchesSearch(term,[
    r.date,r.label,r.memo,won(r.amount),r.treatment && treatmentLabels[r.treatment],
  ])),order,r=>r.date,r=>r.amount);
  return <details className="border-t py-3">
    <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
      <span>{title} <span className="text-xs text-muted-foreground">{entries.length}건</span></span>
      {showTotal && <span className="ml-3 tabular">{won(entries.reduce((sum,r)=>sum+r.amount,0))}</span>}
    </summary>
    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{note}</p>
    {entries.length>0 && <ReviewTools active={!!term || order!=="default"} reset={()=>{setTerm("");setOrder("default")}}
      info={term ? `검색 결과 ${visible.length}건 · 위 요약은 조회 기간 전체 기준` : undefined}>
      <input type="search" aria-label={title+" 검색"} placeholder="일자·항목·금액·메모 검색" value={term} onChange={e=>setTerm(e.target.value)}/>
      <ReviewSelect label={title+" 정렬"} value={order} change={setOrder}/>
    </ReviewTools>}
    {entries.length>0 && !visible.length ? <p role="status" className="py-3 text-sm">일치하는 내역이 없습니다.</p> : entries.length ? <ul className="mt-2 max-h-80 divide-y overflow-auto overscroll-contain pr-1" aria-label={title}>
      {visible.map(r=><li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2.5 text-sm">
        <div className="min-w-0">
          <p className="break-words">{r.label || "적요 없음"}</p>
          <p className="break-words text-xs text-muted-foreground">{r.date}{r.memo ? " · " + r.memo : ""}</p>
          {r.treatment && <p className="mt-0.5 text-xs text-muted-foreground">{treatmentLabels[r.treatment] ?? r.treatment}</p>}
        </div>
        <span className="tabular whitespace-nowrap">{won(r.amount)}</span>
      </li>)}
    </ul> : <p className="mt-2 text-xs text-muted-foreground">이 기간에 기록된 내역이 없습니다.</p>}
  </details>;
}

function CashReferenceData({from,to}:{from:string;to:string}) {
  const {data,isPending,isError,refetch}=useQuery<FinancialCashReference>({
    queryKey:["/api/admin/financial-statement/cash-reference",from,to],
    queryFn:async ({signal})=>{
      const query=new URLSearchParams({from,to});
      const response=await fetch(API_BASE + "/api/admin/financial-statement/cash-reference?" + query,{credentials:"include",cache:"no-store",signal});
      if(!response.ok) throw new Error("참고 내역 요청 실패");
      return response.json();
    },
    gcTime:0,
    retry:false,
  });
  if(isPending) return <p className="mt-4 text-sm text-muted-foreground" role="status">참고 내역을 불러오는 중입니다.</p>;
  if(isError || !data) return <div className="mt-4 flex flex-wrap items-center gap-2 text-sm" role="alert">참고 내역을 불러오지 못했습니다.<Button size="sm" variant="outline" onClick={()=>refetch()}>다시 불러오기</Button></div>;
  return <div className="mt-4">
    <RecordList title="개인 가계부 지출" note="개인 가계부에 저장된 지출입니다. 사업 손익에는 포함되지 않습니다." entries={data.personal}/>
    <RecordList title="통장 대출 관련 출금" note="통장 검토에서 ‘대출 관련’으로 분류된 출금 전액입니다. 원금·이자나 사업용·개인용을 추정하지 않으며, 이 목록을 사업 손익에 더하지 않습니다." entries={data.bankLoans}/>
    <RecordList title="사업 장부에 이미 등록된 대출·이자" note="대출·이자 항목으로 저장된 지출과 현재 비용 구분입니다. 위 통장 출금과 같은 거래일 수 있으므로 두 목록을 합산하지 않습니다." entries={data.businessLoans} showTotal={false}/>
  </div>;
}

export function FinancialCashReferencePanel({from,to}:{from:string;to:string}) {
  const [visible,setVisible] = useState(false);
  return <Card className="mb-6 p-5 print:hidden">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold">개인 지출 · 대출 상환</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">선택 기간의 참고 내역입니다. 사업 손익 합계와 별개입니다.</p>
      </div>
      <Button type="button" variant="outline" size="sm" aria-expanded={visible} onClick={()=>setVisible(v=>!v)}>{visible?"참고 내역 닫기":"참고 내역 보기"}</Button>
    </div>
    {visible && <CashReferenceData from={from} to={to}/>}
  </Card>;
}
