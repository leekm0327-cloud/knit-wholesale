// Each trial predicts a known result using observations from strictly earlier dates.
export type Trial = { actual: number; usual: number; recent: number };
export function reviewForecast(trials: Trial[]) {
  const comparable = trials.filter(t=>[t.actual,t.usual,t.recent].every(Number.isFinite));
  const count = comparable.length;
  if (count < 4) return { count, useRecent:false, usualError:null, recentError:null };
  let usual = 0, recent = 0, wins = 0;
  for (const t of comparable) {
    const a = Math.abs(t.usual-t.actual);
    const b = Math.abs(t.recent-t.actual);
    usual += a;
    recent += b;
    if (b < a) wins++;
  }
  // Prefer the established estimate for ties or gains driven by just one unusual day.
  const useRecent = usual>0 && recent<=usual*0.85 && wins*5>=count*3;
  return {count,useRecent,usualError:usual/count,recentError:recent/count};
}
