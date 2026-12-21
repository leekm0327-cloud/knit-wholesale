export const supplyStates = ['needed', 'ordered', 'partial', 'received', 'cancelled', 'refund_pending', 'refunded', 'recorded'] as const;
export type SupplyState = typeof supplyStates[number];
export const supplyLabels: Record<SupplyState, string> = { needed: '발주 필요', ordered: '입고 대기', partial: '일부 입고', received: '입고 완료', cancelled: '취소', refund_pending: '환불 대기', refunded: '환불 완료', recorded: '기존 기록' };
export type SupplyRecord = {
    id: number;
    orderDate: string;
    vendor: string;
    body: string;
    amount: number;
    staffId: number;
    staffName: string;
    updatedAt: number;
    status: SupplyState;
    destination: string;
    expectedDate: string;
    link: string;
    note: string;
    receivedBy: string;
    receivedAt: number | null;
    productId: number | null;
    lines?: import('./supply-lines').SupplyLine[];
};
export type SupplyTemplate = {
    id: number;
    name: string;
    vendor: string;
    body: string;
    link: string;
    destination: string;
};
export type BeanStock = {
    productId: number;
    name: string;
    available: number;
    tracked: number;
    grams: number | null;
    minimumGrams: number | null;
    version: number;
    updatedBy: string;
    updatedAt: number | null;
};
export type SupplyEvent = {
    id: number;
    status: SupplyState;
    note: string;
    staffName: string;
    createdAt: number;
};

export function canEditSupply(r: {status: string; receivedAt?: number | null}) {
    return r.receivedAt == null && ['needed', 'ordered', 'partial', 'recorded'].includes(r.status);
}

export function supplyLinkIssue(value: string) {
    const link = value.trim();
    if (!link) return '';
    if (link.length > 2000) return '구매 링크는 2,000자 이내로 입력해 주세요.';
    if (/^https?:\/\/[^\s/\\?#]/i.test(link)) {
        try {
            if (new URL(link).hostname) return '';
        } catch { /* Show the same guidance for a malformed address. */ }
    }
    return '구매 링크에는 http 또는 https로 시작하는 주소를 입력해 주세요. 구매처 이름은 메모에 적어 주세요.';
}
