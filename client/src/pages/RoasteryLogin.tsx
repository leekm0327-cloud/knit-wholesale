import {useRef,useState} from 'react';
import {apiRequest,queryClient} from '@/lib/queryClient';
import './roastery-shipping.css';
export default function RoasteryLogin(){
 const [username,setUsername]=useState('클라리멘토'),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');const lock=useRef(false);
 async function submit(e:React.FormEvent){e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');try{
  const r=await apiRequest('POST','/api/auth/login',{businessName:username.trim(),password,rememberMe:false,expectedRole:'roastery'});
  const user=await r.json();if(user.role!=='roastery')throw Error('로스터리 전용 계정이 필요합니다.');
  queryClient.clear();queryClient.setQueryData(['/api/auth/me'],user);setPassword('');
 }catch(e:any){setError(e.message||'로그인하지 못했습니다.');}finally{lock.current=false;setBusy(false);}}
 return <main className="roastery roastery-login">
  <header className="ship-heading"><p className="ship-kicker">KNIT COFFEE · FULFILLMENT</p><h1>클라리멘토 송장 입력</h1><p>이 주소를 즐겨찾기에 저장하면 다음에도 바로 열 수 있어요.</p></header>
  <form className="ship-panel ship-fields" onSubmit={submit}>
   <label>클라리멘토 아이디<input type="text" autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)}/></label>
   <label>비밀번호<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
   {error&&<p className="ship-error" role="alert">{error}</p>}
   <button className="ship-primary" disabled={busy}>{busy?'로그인 중…':'출고 작업 열기'}</button>
  </form>
  <p className="ship-muted">비밀번호 변경이나 접근 권한이 필요하면 니트커피 담당자에게 문의해 주세요.</p>
 </main>;
}
