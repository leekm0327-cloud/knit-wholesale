import { useState, useEffect } from 'react';
import { matchesSearch, ResetFilters } from "@/components/AdminListTools";
import { Link, useRoute } from 'wouter';
import { ArrowUpRight } from 'lucide-react';
import { AdminLayout, menuTerms } from '@/components/AdminLayout';
import { navigationFor } from '@/lib/admin-navigation';
import { site } from '@/lib/site';

const { modules: adminModules, items: adminNavigation } = navigationFor(site);
import { useAuth } from '@/lib/auth';
import "./admin-finance.css";

const sections: Record<string, { title: string; paths: string[] }[]> = {
 online: [
  { title: "채널별 주문", paths: ["online-inbox", "smartstore-orders", "cafe24-orders"] },
  { title: "리뷰와 방문", paths: ["review-alerts", "web-analytics"] },
  { title: "쇼핑몰 관리", paths: ["shop-care"] },
 ],
 purchase: [
  { title: "발주와 출고", paths: ["purchases", "roastery-shipping/manage"] },
  { title: "공급처와 매장", paths: ["suppliers", "staff/supply"] },
 ],
 store: [
  { title: "오늘의 운영", paths: ["operations-calendar", "staff/handover", "staff/logs"] },
  { title: "메뉴와 품질", paths: ["manuals", "espresso", "dessert-items"] },
  { title: "매출과 성과", paths: ["store-performance", "pos-sales", "store-sales"] },
  { title: "고객 안내", paths: ["news", "popup-notices"] },
 ],
 people: [
  { title: "근무 관리", paths: ["staff/schedule", "staff/attendance", "staff/leave"] },
  { title: "계정과 공지", paths: ["staff", "staff/notices"] },
 ],
 sales: [
  { title: "상담과 방문", paths: ["inquiries", "visit-setups", "chat", "board"] },
  { title: "거래처 관리", paths: ["customers", "customer-activity"] },
  { title: "견적과 주문", paths: ["offer-list", "quotes", "order-summary", "orders", "transactions"] },
 ],
 finance: [
  { title: "경영 성과", paths: ["dashboard-pnl", "financials"] },
  { title: "지출 관리", paths: ["money", "cost-sides", "expense-import", "expense-cleanup", "expense-duplicates"] },
  { title: "수금과 지급", paths: ["bank-review", "balances", "supplier-payments", "supplier-balances"] },
  { title: "월말 정산", paths: ["settlement-review", "tax-invoices"] },
 ],
 settings: [
  { title: "상품과 비용", paths: ["products", "tea-catalog", "product-categories", "fixed-cost-items"] },
  { title: "알림과 자동화", paths: ["kakao", "alimtalk", "automation"] },
  { title: "관리 권한과 기록", paths: ["managers", "activity-logs", "backup", "sites"] },
 ],
};

export default function AdminWorkspace() {
 const [,params]=useRoute('/admin/workspace/:group');
 const {user}=useAuth();
 const group=adminModules.find(g=>g.id===params?.group);
 const [term,setTerm]=useState("");
 useEffect(() => setTerm(""), [group?.id]);
 const allowed=adminNavigation.filter(i=>i.group===group?.id&&(!i.owner||(user as any)?.adminRole==='owner'));
 const items=allowed.filter(item=>matchesSearch(term,[item.label,menuTerms[item.path],group?.label]));
 // 도매사이트의 묶음은 본사와 달라서 소제목 없이 그대로 늘어놓는다.
 const groups=site==="wholesale"?undefined:sections[group?.id ?? ""];
 const listed=groups?.flatMap(section=>section.paths) ?? [];
 const other=items.filter(i=>!listed.includes(i.path.replace("/admin/","")));
 const link=(i:typeof items[number])=>(
   <Link className="erp-module" key={i.path} href={i.path}>
     <strong>{i.label}</strong>
     {i.owner && <small>대표 전용</small>}
     <ArrowUpRight size={18} aria-hidden="true" />
   </Link>
 );
 return (
  <AdminLayout>
   <div className="flow-page erp-page">
    <div className="erp-page-heading"><h1>{group?.label || '메뉴를 찾을 수 없습니다'}</h1></div>
    {allowed.length > 0 && <div className="flow-tools">
      <input type="search" value={term} aria-label="현재 메뉴에서 찾기" placeholder="업무명이나 키워드로 찾기" onChange={e=>setTerm(e.target.value)}/>
      <span role="status">{items.length ? `${items.length}개 메뉴` : "일치하는 메뉴가 없습니다."}</span>
      <ResetFilters active={!!term} reset={()=>setTerm("")}/>
    </div>}
    {groups && <div className="fin-index">
     {groups.map(section=>{
       const links=section.paths.flatMap(path=>items.filter(i=>i.path==="/admin/"+path));
       return links.length ? <section key={section.title}>
         <h2>{section.title}</h2>
         <div>{links.map(link)}</div>
       </section> : null;
     })}
    </div>}
    {other.length>0 && <div className="erp-module-grid">{other.map(link)}</div>}
    {items.some(i=>i.path==="/admin/bank-review") && <p className="erp-integration">통장 내역에서 입출금을 조회하고 장부에 반영할 수 있습니다.</p>}
    <Link className="erp-text-link" href="/admin">오늘로 돌아가기</Link>
   </div>
  </AdminLayout>
 );
}
