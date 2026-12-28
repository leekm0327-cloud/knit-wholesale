import type { ReactNode } from "react";
import { Link } from "wouter";
import { PartnerEntry } from "@/components/PartnerEntry";
import { useAuth } from "@/lib/auth";
import { PRIVACY_EFFECTIVE_DATE, PRIVACY_EFFECTIVE_ON, PRIVACY_TEXT } from "@/content/privacy";
import { PRIVACY_TEXT_20270101 } from "@/content/privacy-20270101";

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\{[^|}]+\|[^}]+\})/).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("{")) {
      const [label, url] = part.slice(1, -1).split("|");
      return <a key={i} href={url} target="_blank" rel="noopener noreferrer">{label}</a>;
    }
    return part;
  });
}

function render(lines: string[]): ReactNode[] {
  const out: ReactNode[] = [];
  let items: string[] = [];
  const flush = () => {
    if (items.length) out.push(<ul key={`list-${out.length}`}>{items.map(t => <li key={t}>{inline(t)}</li>)}</ul>);
    items = [];
  };
  for (const line of lines) {
    if (line[0] === "-") { items.push(line.slice(1)); continue; }
    flush();
    const key = out.length, rest = line.slice(1);
    if (line[0] === "@") out.push(<h2 key={key}>{rest}</h2>);
    else if (line[0] === "#") out.push(<h3 key={key}>{rest}</h3>);
    else out.push(<p key={key}>{inline(line)}</p>);
  }
  flush();
  return out;
}

export default function Privacy() {
  const { user } = useAuth();
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), started = today >= PRIVACY_EFFECTIVE_ON;
  const next = { date: PRIVACY_EFFECTIVE_DATE, text: PRIVACY_TEXT }, before = { date: "2027년 1월 1일", text: PRIVACY_TEXT_20270101 };
  const now = started ? next : before, other = started ? before : next;
  const page = (text: string) => { const [, intro, ...body] = text.split("\n"); return <><p>{inline(intro)}</p>{render(body)}</>; };
  return (
    <PartnerEntry layout="records" section="PRIVACY" title="개인정보 처리방침" description={`${now.date} 시행`}
      back={user ? <Link href="/catalog">상품 발주</Link> : <Link href="/login">도매 소개</Link>}>
      <article className="policy" data-testid="privacy-policy">
        {!started && <p data-testid="privacy-upcoming">{other.date}부터 방침이 바뀝니다. 장애에 대비한 백업을 암호로 잠가 Cloudflare(미국)에도 보관하는 내용입니다. 바뀔 방침은 이 화면 맨 아래에서 볼 수 있습니다.</p>}
        {page(now.text)}
        <details data-testid="privacy-other"><summary className="cursor-pointer py-3">{started ? `이전 방침 (${other.date} 시행)` : `바뀔 방침 (${other.date} 시행)`}</summary>{page(other.text)}</details>
      </article>
    </PartnerEntry>
  );
}
