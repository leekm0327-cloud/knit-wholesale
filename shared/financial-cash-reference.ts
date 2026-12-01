export type FinancialCashReferenceRow = {
  id: number;
  date: string;
  label: string;
  memo: string;
  amount: number;
  treatment?: string;
};
export type FinancialCashReference = {
  from: string;
  to: string;
  personal: FinancialCashReferenceRow[];
  bankLoans: FinancialCashReferenceRow[];
  businessLoans: FinancialCashReferenceRow[];
};
