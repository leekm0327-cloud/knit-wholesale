export function SeparateShippingNotice() {
  return <div className="border-l-2 border-current pl-3 text-sm leading-relaxed break-keep" data-testid="notice-separate-shipping">
    <p className="font-medium">차는 따로 보내 드립니다.</p>
    <p className="mt-1 text-muted-foreground">차는 니트커피에서 직접 발송하므로 다른 상품과 도착하는 날이 다를 수 있습니다.</p>
  </div>;
}
