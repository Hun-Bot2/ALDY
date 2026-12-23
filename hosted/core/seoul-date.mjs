/** The calendar day of a moment in the app's time zone (Asia/Seoul): 'YYYY-MM-DD'. toISOString() gives the UTC day,
 * which is the day before until 09:00 in Korea. */
export const seoulDate=date=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
