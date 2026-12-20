// 알디, the main character on the dashboard. Her looks open by draws (character-unlocks.mjs, draw-ticket-v2).

/** moved: a draw just opened something · happy: recorded today · ok: since yesterday · charging: two days or more. */
export function companionMood({total,today_done,idle_days,opened=false}){
  if(opened)return 'moved';
  if(today_done)return 'happy';
  return total===0||idle_days<=1?'ok':'charging';
}
export const LINES=Object.freeze({ok:'오늘은 어떤 문제를 풀까요?',happy:'오늘 기록, 잘 받았어요!',moved:'새로 열렸어요! 꾸미기에서 골라 보세요.',
  charging:'충전 중이에요. 문제를 풀면 일어나요.'});
