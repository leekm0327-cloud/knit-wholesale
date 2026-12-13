import { Component, type ReactNode } from "react";
import { recoveryLinks } from "./RecoveryLinks";

// 화면 렌더 중 예외가 나도 흰 화면이 되지 않도록 감싸는 안전망.
// (예: 저장된 데이터가 손상되어 JSON.parse가 실패하는 경우)
type Props = { children: ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: any) {
    console.error("[ErrorBoundary]", error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const [home] = recoveryLinks(window.location.hash.slice(1));
    return (
      <main className="knit-not-found" role="alert">
        <div>
          <span>KNIT COFFEE</span>
          <h1>화면을 열 수 없습니다</h1>
          <p>저장하지 않은 입력은 사라질 수 있습니다. 주문이나 신청을 보낸 직후라면 내역을 먼저 확인해 주세요.</p>
          <nav className="knit-recovery" aria-label="화면 복구">
            <button type="button" onClick={() => window.location.reload()} data-testid="button-reload">새로고침</button>
            <button type="button" onClick={() => {
              const url = new URL(window.location.href);
              url.search = "";
              url.hash = home.href;
              window.history.replaceState(null, "", url.href);
              window.location.reload();
            }}>{home.label} →</button>
          </nav>
        </div>
      </main>
    );
  }
}
