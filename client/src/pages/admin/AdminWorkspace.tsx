import { Link, useRoute } from 'wouter';
import { ArrowUpRight } from 'lucide-react';
import { AdminLayout } from '@/components/AdminLayout';
import { adminModules, adminNavigation } from '@/lib/admin-navigation';
import { useAuth } from '@/lib/auth';
import "./admin-finance.css";

const sections: Record<string, { title: string; paths: string[] }[]> = {
 sales: [
  { title: "상담과 방문", paths: ["inquiries", "visit-setups", "chat", "board"] },
  { title: "거래처 관리", paths: ["customers", "customer-activity"] },
  { title: "견적과 주문", paths: ["offer-list", "quotes", "order-summary", "orders", "transactions"] },
 ],
 finance: [
  { title: "경영 성과", paths: ["dashboard-pnl", "financials"] },
  { title: "지출 관리", paths: ["money", "expense-import", "expense-cleanup", "expense-duplicates"] },
  { title: "수금과 지급", paths: ["bank-review", "balances", "supplier-payments", "supplier-balances"] },
  { title: "월말 정산", paths: ["settlement-review", "tax-invoices"] },
 ],
 settings: [
  { title: "상품과 비용", paths: ["products", "product-categories", "fixed-cost-items"] },
  { title: "알림과 자동화", paths: ["kakao", "alimtalk", "automation"] },
  { title: "관리 권한과 기록", paths: ["managers", "activity-logs", "backup"] },
 ],
};

export default function AdminWorkspace() {
 const [,params]=useRoute('/admin/workspace/:group');
 const {user}=useAuth();
 const group=adminModules.find(g=>g.id===params?.group);
 const items=adminNavigation.filter(i=>i.group===group?.id&&(!i.owner||(user as any)?.adminRole==='owner'));
 const groups=sections[group?.id ?? ""];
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
   <div className="erp-page">
    <div className="erp-page-heading"><h1>{group?.label || '메뉴를 찾을 수 없습니다'}</h1></div>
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
