import type { ReactNode } from "react";
import { Link } from "wouter";
import { PartnerEntry } from "@/components/PartnerEntry";
import { useAuth } from "@/lib/auth";
import { PRIVACY_EFFECTIVE_DATE, PRIVACY_TEXT } from "@/content/privacy";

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
  const [, intro, ...body] = PRIVACY_TEXT.split("\n");
  return (
    <PartnerEntry layout="records" section="PRIVACY" title="개인정보 처리방침" description={`${PRIVACY_EFFECTIVE_DATE} 시행`}
      back={user ? <Link href="/catalog">상품 발주</Link> : <Link href="/login">도매 소개</Link>}>
      <article className="policy" data-testid="privacy-policy"><p>{inline(intro)}</p>{render(body)}</article>
    </PartnerEntry>
  );
}
