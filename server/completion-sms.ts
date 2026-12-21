// Owner order alerts and summaries only. Kakao template acknowledgements use separate rules.
export type CompletionReceipt = {
  kind: 'accepted' | 'delivered' | 'rejected' | 'unknown';
  detail: string;
  messageId?: string;
  missingSubject?: boolean;
};
export type CompletionAttempt = { to:string; from:string; text:string; at:number };
const record=(v:unknown):v is Record<string,unknown>=>v!==null && typeof v==='object' && !Array.isArray(v);
const phone=(v:unknown)=>typeof v==='string'?v.replace(/[\s()-]/g,''):'';
const body=(v:unknown)=>typeof v==='string'?v.replace(/\r\n?/g,'\n').trim():'';
const codeOf=(v:unknown)=>(typeof v==='number'||typeof v==='string')&&/^\d{4}$/.test(String(v))?String(v):'';
const messageId=(v:unknown)=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{7,127}$/.test(v)&&!v.startsWith('G4V')?v:'';
export const uncertain=(detail:string):CompletionReceipt=>({kind:'unknown',detail});
const positive=['2000','3000','4000'];
// Only explicit negative results are failures. An unknown code is not a failed delivery.
const reasons:Record<string,string>={
  1010:'필수 입력값 누락',1013:'단문 제목 사용 불가',1014:'제목 길이 초과',1026:'수신번호 중복',
  1028:'지원하지 않는 문자',1029:'문자 인코딩 오류',1030:'잔액 부족',1031:'글자 수 초과',
  1060:'발신번호 차단',1061:'수신 거부',1062:'발신번호 미등록',1064:'신고 차단',1065:'발신자 설정 차단',
  2011:'메시지 형식 오류',2012:'대체 발송 오류',2024:'서버 오류',2025:'잔액 차감 실패',2061:'수신 거부',
  2062:'발신번호 미등록',2064:'신고 차단',2065:'발신자 설정 차단',2230:'잔액 부족',2254:'스팸 처리',
  3010:'수신번호 형식 오류',3011:'형식 오류',3012:'연동 서버 오류',3013:'발신번호 오류',3024:'서버 오류',
  3031:'전송 불가',3032:'미가입 번호',3040:'전송 시간 초과',3041:'단말기 사용 중',3042:'음영 지역',3043:'전원 꺼짐',
  3044:'메시지 저장 공간 부족',3045:'일시 정지',3046:'단말기 문제',3047:'수신 거절',3050:'문자 미지원',
  3051:'착신 불가',3052:'통신사 삭제',3053:'통신사 대기열 초과',3054:'통신사 스팸 차단',3055:'스팸 차단',
  3056:'무선망 실패',3057:'단말기 전송 실패',3058:'전송 경로 없음',3059:'발신번호 변작 차단',3060:'성인 인증 실패',
  3061:'수신 거부',3062:'수신자 응답 없음',3063:'중복 메시지 차단',3112:'발신번호 차단',3113:'번호도용문자 차단',
};
const failure=(code:string)=>'발송 실패 · '+(reasons[code]||'접수 거절')+' ('+code+')';
const receiptLabels:Record<string,string>={
  '2000':'솔라피 접수','3000':'통신사 접수','4000':'솔라피 발송 완료','1010':reasons['1010'],
};

// Only display previously confirmed codes. Do not replay free-form error text as a receipt.
export function previousSmsResult(detail:string,status:string):string {
  const code=detail.match(/\((\d{4})\)$/)?.[1];
  if(!code || !receiptLabels[code] || status!==(code==='1010'?'fail':'ok'))return '';
  return receiptLabels[code]+' ('+code+')';
}

function classify(row:Record<string,unknown>,key:string):CompletionReceipt {
  const code=codeOf(row.statusCode);
  const id=messageId('messageId' in row?row.messageId:key);
  if(!id || (key && key!==id))return uncertain('메시지 ID 확인 필요'+(code?' ('+code+')':''));
  if(positive.includes(code))return {kind:code==='4000'?'delivered':'accepted',messageId:id,
    detail:receiptLabels[code]+' ('+code+')'};
  if(code==='1010' && row.type==='LMS' && (row.subject===null||row.subject===''))
    return {kind:'rejected',messageId:id,detail:'장문 문자 제목 누락 (1010)',missingSubject:true};
  if(reasons[code]||/^1\d{3}$/.test(code))return {kind:'rejected',messageId:id,detail:failure(code)};
  return {...uncertain(code?'상태 확인 필요 ('+code+')':'상태 코드 없음'),messageId:id};
}

function rows(list:unknown):[string,unknown][] {
  if(Array.isArray(list))return list.map(row=>['',row]);
  return record(list)?Object.entries(list):[];
}

export function completionResponse(data:unknown,attempt:CompletionAttempt):CompletionReceipt {
  if(!record(data))return uncertain('응답 형식 확인 필요');
  const errors='failedMessageList' in data?data.failedMessageList:[];
  const entries=rows(data.messageList);
  if(!Array.isArray(errors))return uncertain('실패 목록 형식 확인 필요');
  const count=record(data.groupInfo)?data.groupInfo.count:undefined;
  if(errors.length){
    const code=record(errors[0])?codeOf(errors[0].statusCode):'';
    if(errors.length!==1||entries.length||!code||positive.includes(code)||code==='3014'||
      (record(count)&&Number(count.registeredSuccess)>0))return uncertain('접수와 실패 내역 확인 필요');
    return {kind:'rejected',detail:failure(code)};
  }
  if(count!==undefined && (!record(count) ||
    Object.entries({total:1,registeredSuccess:1,registeredFailed:0}).some(([k,v])=>
      k in count && count[k]!==v && count[k]!==String(v))))return uncertain('접수 건수 불일치');
  if(entries.length!==1)return uncertain(entries.length?'복수 메시지 응답':'메시지 목록 없음');
  const [key,row]=entries[0];
  if(!record(row)||('to' in row && phone(row.to)!==attempt.to)||('from' in row && phone(row.from)!==attempt.from)||
    ('text' in row && body(row.text)!==body(attempt.text)))return uncertain('발송 정보 불일치');
  return classify(row,key);
}

export const windowMs=90000;
export function completionHistory(data:unknown,attempt:CompletionAttempt,knownId=''):CompletionReceipt {
  if(!record(data)||data.nextKey||(!record(data.messageList)&&!Array.isArray(data.messageList)))
    return uncertain('조회 범위 확인 필요');
  // A new-order alert may carry the very same order number. Require the full summary,
  // matching phones, SMS/LMS and the original reservation window, even for a known ID.
  const matches=rows(data.messageList).filter(([,r])=>record(r)&&
    (r.type==='SMS'||r.type==='LMS')&&phone(r.to)===attempt.to&&phone(r.from)===attempt.from&&
    typeof r.dateCreated==='string'&&Math.abs(Date.parse(r.dateCreated)-attempt.at)<=windowMs&&
    !!attempt.text&&body(r.text)===body(attempt.text));
  if(matches.length!==1)return uncertain(matches.length?'일치하는 문자가 여러 건이에요':
    rows(data.messageList).length?'번호·시각·내용이 모두 일치하는 문자가 없어요':'해당 시각 발송 이력이 없어요');
  const [key,row]=matches[0];
  const result=classify(row as Record<string,unknown>,key);
  return knownId && knownId!==result.messageId?uncertain('메시지 ID 불일치'):result;
}
