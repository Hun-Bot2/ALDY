// What a local API answer may say about a failure. Sentences written for the learner and checks written by this code pass;
// what the system, Git or the JSON parser said (paths, internals) stays in the log and becomes a sentence instead.
export const ERROR_TEXT=Object.freeze({
  request:'요청 형식이 맞지 않아요. 앱을 다시 열고 시도해 주세요.',
  repository:'저장소를 읽지 못했어요. 저장소 폴더와 브랜치를 확인해 주세요.',
  other:'요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
});
// An absolute path on macOS, Linux or Windows; an address (https://…) and an API path (/problems) are not one.
const PATH=/(^|[\s'"(])(\/(Users|home|private|var|tmp|opt|usr|Applications|Volumes)\/|[A-Za-z]:\\)/;

export function publicError(error,log=text=>console.error(text)){
  const text=typeof error?.message==='string'?error.message:'';
  let answer=null;
  if(error instanceof SyntaxError)answer=ERROR_TEXT.request;
  else if(/^git [a-z-]+ failed/.test(text))answer=ERROR_TEXT.repository;
  else if(!text||PATH.test(text)||error instanceof TypeError||error instanceof ReferenceError||/^(E[A-Z]+|ERR_[A-Z_]+)$/.test(String(error.code??'')))answer=ERROR_TEXT.other;
  if(answer)log('request failed: '+(text||'unknown error'));
  return answer??text;
}
