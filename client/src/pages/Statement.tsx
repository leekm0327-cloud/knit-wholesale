import { AppHeader } from "@/components/AppHeader";
import { StatementTools } from "@/components/DocumentTools";

export default function Statement() {
  return (
    <div className="min-h-screen bg-background partner-editorial partner-statement">
      <div className="no-print"><AppHeader /></div>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 print:px-0 print:py-0">
        <div className="partner-pagehead mb-6 no-print">
          <p className="partner-kicker">ACCOUNT STATEMENT</p>
          <h1 className="font-display mt-1 text-xl font-semibold text-foreground">거래내역서</h1>
        </div>
        <StatementTools />
      </main>
    </div>
  );
}
