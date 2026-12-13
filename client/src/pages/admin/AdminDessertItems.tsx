import { AdminLayout } from "@/components/AdminLayout";
import { DessertItemManager } from "@/components/DessertItemManager";

export default function AdminDessertItems() {
  return <AdminLayout><div className="admin-desk erp-page desk-page desk-dessertitems">
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div><div className="eyebrow">Desserts</div><h1 className="desk-title">디저트 목록</h1><p className="mt-2 text-sm text-muted-foreground">직원들이 생산·폐기를 기록할 때 선택하는 품목을 관리합니다.</p></div>
      <a href="?tab=dessert#/admin/staff/logs" className="desk-link">생산·폐기 기록 보기</a>
    </div>
    <DessertItemManager />
  </div></AdminLayout>;
}
