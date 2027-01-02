export type BeanStage = 'waiting' | 'ready' | 'shared' | 'complete' | 'review' | 'stopped';
export type SummaryState = 'none' | 'sending' | 'accepted' | 'delivered' | 'unknown' | 'rejected' | 'blocked';
/** 완료 문자가 나가지 않았거나 접수를 확인하지 못한 상태. 소유자가 문자 없이 완료할 수 있다. */
export const smsFailed = (sms: SummaryState) => ['rejected', 'blocked', 'unknown'].includes(sms);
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
