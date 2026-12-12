import { staffFeedback } from "@/lib/staff-feedback";
import "./staff-work.css";

type Props = {
  retry: () => unknown;
  subject?: string;
  error?: unknown;
  loading?: boolean;
};

export default function StaffQueryError({ retry, subject = "정보", error, loading = false }: Props) {
  return (
    <div className="staff-retry" aria-busy={loading}>
      <div role="alert">
        <strong>{subject} 조회에 실패했습니다.</strong>
        <p>{staffFeedback(error, true)}</p>
      </div>
      <button type="button" className="s-pill line" disabled={loading} onClick={() => retry()}>
        {loading ? "불러오는 중…" : "다시 불러오기"}
      </button>
    </div>
  );
}
