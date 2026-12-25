import { useLayoutEffect, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { PublicFooter } from "./BusinessInfo";
import "@/pages/landing.css";
import "@/pages/wholesale-editorial.css";

export function markInquiryType(type: "wholesale" | "both" | "consulting") {
  try { sessionStorage.setItem("knit.inquiryType", type); } catch {}
  window.scrollTo(0, 0);
}

type EntryProps = {
  section: string;
  title: string;
  description: string;
  children: ReactNode;
  back: ReactNode;
  guide?: ReactNode;
  layout?: "signup" | "account" | "records";
};

export function PartnerEntry({ section, title, description, children, guide, back, layout = "account" }: EntryProps) {
  useLayoutEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="knit-public knit-editorial">
      <header className="landing-header">
        <div className="landing-wrap landing-bar">
          <Link href="/login" aria-label="니트커피 도매 홈">
            <img className="landing-logo" src="/knit-logo-horizontal.svg" alt="니트커피" width="112" height="28" />
          </Link>
          <div className="entry-back"><ArrowLeft size={15} aria-hidden="true" />{back}</div>
        </div>
      </header>
      <main className={`landing-wrap entry-page entry-${layout}`}>
        <div className="entry-heading">
          <p className="public-kicker" lang="en">{section}</p>
          <h1>{title}</h1>
          <p className="entry-description">{description}</p>
          {guide}
        </div>
        <div className="entry-content">{children}</div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function EntryInput({ label, ...props }: ComponentPropsWithoutRef<"input"> & { label: string }) {
  const [visible, setVisible] = useState(false);
  if (props.type !== "password") return <input {...props} />;
  return (
    <div className="entry-password">
      <input {...props} type={visible ? "text" : "password"} spellCheck={false} autoCapitalize="none" />
      <button type="button" aria-label={label + " 표시"} aria-pressed={visible} aria-controls={props.id}
        onClick={() => setVisible(current => !current)}>
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}
