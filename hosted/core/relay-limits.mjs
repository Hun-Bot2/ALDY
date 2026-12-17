// What one solved.ac account may use through ALDY's sign-in relay (docs/product.md R43). One file for the relay, the app
// screen and the tests, so the number on the screen is the number the relay enforces. Units are solved.ac's own:
// a problem search costs 3, any other request 1.
export const COST=Object.freeze({search:3,other:1});
export const USER_LIMIT=Object.freeze({
  max:500,     // the most that can be saved up; a new account starts full
  daily:60,    // added at 00:00 in Korea
});
// The whole app, one day. At most a tenth of Cloudflare's free 100,000 requests and a third of its 100,000 row writes
// (3 rows a request), which leaves room for sign-ins and refused requests. An ordinary day is 36
// units in 14 requests, so this is about 700 people. solved.ac's own limit for the app is four times higher.
export const APP_LIMIT=Object.freeze({units:30_000,requests:10_000});
// Requests sent although nothing is left. The app stops by itself, so only a changed app or a script gets this far.
export const BLOCK=Object.freeze({refusals:20,days:Object.freeze([1,7,null])}); // null: until the owner lifts it
export const KEEP_DAYS=30;
// solved.ac's own budget for one app key (docs/reference/solved-ac-openapi-v4.json, "Rate limits"), shown to a learner who
// uses their own. solved.ac can raise it for an app.
export const OWN_KEY_LIMIT=Object.freeze({max:600,per_second:2});
// The most each button can cost, for the list in settings. relay-limits.test.mjs derives them from the code that searches.
export const ACTION_COST=Object.freeze({refresh:18,record:1,month:312,search_page:3,past_solves:93,placement:24});
const KST=9*3600e3,DAY=864e5;
export const koreaDay=ms=>Math.floor((ms+KST)/DAY);
export const nextRefill=ms=>(koreaDay(ms)+1)*DAY-KST;
