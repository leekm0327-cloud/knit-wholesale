import { useState } from "react";
import "./hide-money.css";

const KEY = "knit.hideMoney";
/** 매장처럼 옆에 사람이 있는 곳에서 금액을 점으로 가린다. 이 기기에만 기억한다. */
export function useHideMoney() {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } });
  const toggle = () => { try { localStorage.setItem(KEY, on ? "0" : "1"); } catch { /* 기억하지 못해도 가리기는 된다 */ } setOn(!on); };
  return { on, toggle };
}
export const HideMoney = ({ on, toggle }: { on: boolean; toggle: () => void }) =>
  <button type="button" className="hide-money" aria-pressed={on} onClick={toggle}>{on ? "금액 보기" : "금액 가리기"}</button>;
