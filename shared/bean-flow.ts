export type BeanStage = 'waiting' | 'ready' | 'shared' | 'complete' | 'review' | 'stopped';
export type SummaryState = 'none' | 'sending' | 'accepted' | 'delivered' | 'unknown' | 'rejected' | 'blocked';
export type BeanEntry = {
  id: number; day: string; sequence: number; name: string; orderNo: string;
  stage: BeanStage; dueAt: number; sharedAt: number | null; confirmedAt: number | null;
  sms: SummaryState; problem: string;
};
export type BeanOverview = {
  enabled: boolean; version: number; smsEnding: string | null;
  entries: BeanEntry[]; openCount: number;
};
export type BeanHandoff = BeanEntry & {
  text: string; excludedCount: number; revision: string; amount: number;
  canShare: boolean; tax: string; taxNote: string; smsEnding: string | null;
  issue: null | {
    date: string; name: string; corpNum: string; ceo: string; email: string;
    supply: number; vat: number; discount: number; method: string; lines: {name:string; qty:number; amount:number}[];
  };
};
