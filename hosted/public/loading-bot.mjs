// ALDY learning bot (branding/learning-bot.svg, traced from the owner artwork; shapes unchanged) as the
// loading indicator. One module for the learning frame, the desktop shell and the native startup pages.
// Elements with class "loading" or "explorer-loading", or a data-loading attribute, get the bot prepended.
export const LEARNING_BOT_VIEWBOX="270 200 740 880";
export const LEARNING_BOT_PATHS=Object.freeze({
 body:[
   "M 701.8 415.1 C 700.4 415.9, 700 417.5, 700 422.7 L 700 429.2 595.8 428.9 C 483.1 428.6, 484.8 428.5, 463.4 434 C 393.5 452, 339.1 514.9, 325.9 593 C 324.3 602.4, 323.5",
   "710.8, 325 726.4 C 328.9 769.7, 347.8 810.1, 379.3 842.6 L 389.1 852.8 376.3 857.1 C 345.4 867.6, 329.1 878.4, 325.2 891.1 C 324.1 894.6, 317.3 916.4, 310.1 939.5 C 303",
   "962.6, 296.5 983.9, 295.9 986.7 C 292.6 1001.1, 303.3 1016, 317.1 1016 C 319.7 1016, 326.5 1014.9, 332.2 1013.6 C 409.3 995.4, 480.1 994, 540.5 1009.5 C 567.7 1016.5,",
   "586.2 1024.7, 608.3 1039.7 C 627.4 1052.6, 626 1052.6, 644 1040.5 C 660.3 1029.7, 677.6 1020.8, 692.5 1015.7 C 755.7 994, 840.7 993.4, 922.5 1014.1 C 938.1 1018.1, 946.9",
   "1016.2, 953.6 1007.3 C 957.2 1002.5, 959.5 993.8, 958.5 988.7 C 957.1 982.1, 927.7 887.3, 926.1 884.2 C 921.8 876.1, 895.3 862.5, 868.5 854.4 C 865.2 853.4, 862.3 852.5,",
   "862.1 852.3 C 861.9 852.1, 864.1 849.4, 867.1 846.3 C 898.6 812.8, 916.8 773.7, 921 730 C 922.7 713.1, 920.7 611.7, 918.4 596.5 C 914.4 569.4, 903.9 541, 889.9 519 L",
   "886.4 513.6 892.2 495.5 C 901.8 465.5, 902.5 466.4, 869.7 467.4 C 803.2 469.3, 796.3 469.3, 791.6 468 C 788.6 467.2, 772.6 457.3, 746.8 440.4 C 707 414.2, 705.1 413.1,",
   "701.8 415.1 M 499.3 474.1 C 438.6 481.2, 388.1 530, 375.4 594 C 373.2 605, 372.1 697.6, 374 715.8 C 379.1 765.6, 407.8 809, 449.6 830 C 464.4 837.4, 470.4 838.7, 507.5",
   "843 C 551.9 848.1, 591.3 862.9, 621.3 885.6 L 627.1 890.1 631.3 886.6 C 638.2 881, 651.8 872.6, 662.7 867.1 C 694.1 851.4, 720.2 844.7, 764.1 841 C 784.3 839.3, 797.4",
   "834.6, 813.6 823.2 C 842.1 803.1, 863.5 766, 869.5 726.5 C 871.4 714.1, 871.7 620, 869.9 605.5 C 867.7 587.8, 860.3 564.9, 852.1 550.8 L 848.5 544.5 837.4 543.9 C 783.5",
   "540.7, 700.8 504.1, 687 477.3 L 684.8 473 595.6 473.1 C 546.6 473.2, 503.3 473.6, 499.3 474.1 M 445 879.6 C 413.7 883.1, 393.7 887.9, 375.7 896.3 L 367 900.3 364.5 908.4",
   "C 361.7 917.8, 351 959.1, 351 960.7 C 351 961.3, 357.6 960.3, 367.3 958.4 C 465.8 938.4, 548.9 951.2, 616.2 996.6 L 626.9 1003.9 640.7 994.7 C 705.6 951.5, 785.8 939.2,",
   "882.3 957.7 C 892.6 959.6, 901.4 960.9, 901.8 960.6 C 902.5 959.9, 892.3 918.4, 888.6 907 C 886.5 900.6, 886.4 900.5, 880 897.3 C 853.7 884.2, 806.6 876.8, 768.5 879.9 C",
   "696.1 885.8, 641.1 915.1, 629.4 954.1 C 627.4 960.8, 626.5 961.4, 625.5 956.8 C 624.4 952.1, 618.5 940.5, 613.4 933.4 C 596.3 909.3, 554.5 889.3, 505.6 881.9 C 493.1 880,",
   "454.4 878.5, 445 879.6"
 ].join(' '),
 antenna:[
   "M 614 229.5 C 587.2 235.6, 568.1 257.8, 566.3 285 C 565.1 304.6, 576.7 323.6, 595.1 332.3 L 602 335.5 602 381.7 L 602 428 571.3 428.3 C 554.3 428.4, 576.4 428.6, 620.3",
   "428.8 L 700 429 700 423 C 700 415.6, 699.5 415.5, 697.5 422.5 L 695.9 428 668.9 428 L 642 428 642 381.5 L 642 335 647.3 332.6 C 670.3 322.4, 683.5 297.2, 678.9 272.4 C",
   "673.5 243.2, 642.9 223, 614 229.5"
 ].join(' '),
 cap:[
   "M 804 331.1 C 796.6 332.1, 764.6 336.5, 733 341 C 677.8 348.8, 675.4 349.3, 672.8 351.8 C 669.2 355.1, 668.3 359.8, 670.4 364.2 C 671.8 366.9, 677.2 370.8, 698.8 384.5 C",
   "713.5 393.8, 740.8 411.3, 759.5 423.4 C 778.2 435.5, 795.3 446, 797.5 446.8 C 800.9 448, 809.6 448.1, 853.5 447.4 C 882.1 446.9, 914.3 446.5, 925 446.5 L 944.5 446.5",
   "944.8 484.9 L 945 523.4 941.6 526.2 C 937 529.9, 935.4 534.8, 933 551.3 C 929.8 573.2, 930.5 577.1, 938.8 582.7 C 945.1 586.9, 968 587.1, 976.1 583 C 984.8 578.5, 985.7",
   "572.3, 981 548.7 C 977.8 532.4, 976.1 528.6, 970 524.6 L 966 522 966 484 L 966 446 969.9 446 C 980.3 446, 986 442.1, 986 434.8 C 985.9 432.5, 985.3 429.4, 984.6 428.1 C",
   "983.3 425.8, 838.1 335.8, 830.1 332.3 C 823.8 329.6, 818 329.3, 804 331.1"
 ].join(' '),
 eyeLeft:[
   "M 504.6 599.5 C 497.3 602.5, 489.9 609.5, 486.3 616.9 C 483.1 623.5, 481.7 644.2, 482.2 679.5 C 482.5 701.4, 482.5 701.5, 485.4 707.8 C 491.6 721.3, 503.8 728.5, 519",
   "727.8 C 533.4 727, 542.3 721.2, 548.7 708.2 L 552.5 700.6 552.5 662.6 C 552.5 617.3, 552.5 617.3, 542.6 607.4 C 532.1 596.9, 517.9 594, 504.6 599.5"
 ].join(' '),
 eyeRight:[
   "M 720.5 599.3 C 713.4 601.7, 708.5 604.7, 704.1 609.5 C 694.7 619.7, 693.8 625.3, 694.2 668.5 L 694.5 702.5 697.3 708.6 C 710.5 737.2, 751.4 736.3, 763.2 707.2 C 765.5",
   "701.6, 765.5 700.9, 765.5 663 L 765.5 624.5 762.7 618.5 C 756.9 606, 746.2 598.9, 732.5 598.3 C 727.7 598.1, 722.9 598.5, 720.5 599.3"
 ].join(' '),
});
const P=LEARNING_BOT_PATHS;
const MARKUP=`<svg viewBox="${LEARNING_BOT_VIEWBOX}" fill="currentColor" fill-rule="evenodd" aria-hidden="true" focusable="false">`+
`<g class="loading-bot-figure"><path d="${P.body}"/><path class="loading-bot-antenna" d="${P.antenna}"/>`+
`<path class="loading-bot-cap" d="${P.cap}"/><path class="loading-bot-eye" d="${P.eyeLeft}"/>`+
`<path class="loading-bot-eye" d="${P.eyeRight}"/></g></svg>`;
// Bot motion only; each page lays out its own loading line. Appears after 300 ms so quick loads do not flash.
const STYLE=`.loading-bot{display:inline-block;flex:none;width:var(--loading-bot-size,56px);aspect-ratio:740/880;color:var(--text-primary,#1f2328);animation:loading-bot-in .24s ease-out .3s backwards}
.loading-bot svg{display:block;width:100%;height:100%;overflow:visible}
.loading-bot-figure{animation:loading-bot-bob .7s ease-in-out infinite alternate}
.loading-bot-antenna{transform-box:fill-box;transform-origin:50% 100%;animation:loading-bot-antenna .9s ease-in-out infinite alternate}
.loading-bot-cap{transform-box:fill-box;transform-origin:15% 70%;animation:loading-bot-cap 1.4s ease-in-out infinite alternate}
.loading-bot-eye{transform-box:fill-box;transform-origin:50% 50%;animation:loading-bot-look 3.2s ease-in-out infinite}
@keyframes loading-bot-in{from{opacity:0}}
@keyframes loading-bot-bob{from{transform:translateY(8px)}to{transform:translateY(-22px)}}
@keyframes loading-bot-antenna{from{transform:rotate(-12deg)}to{transform:rotate(12deg)}}
@keyframes loading-bot-cap{from{transform:rotate(-5deg)}to{transform:rotate(6deg)}}
@keyframes loading-bot-look{0%,18%{transform:none}28%,42%{transform:translateX(-38%)}54%,68%{transform:translateX(38%)}78%,82%{transform:none}86%{transform:scaleY(.12)}90%,100%{transform:none}}
@media (prefers-reduced-motion:reduce){.loading-bot,.loading-bot *{animation:none!important}}`;
const TARGET=".loading,.explorer-loading,[data-loading]";
function ensureStyle(doc){
 if(doc.getElementById("loading-bot-style"))return;
 const style=doc.createElement("style");style.id="loading-bot-style";style.textContent=STYLE;doc.head.append(style);
}
/** A decorative bot; the loading text next to it stays the accessible status. */
export function loadingBot(doc=document){
 ensureStyle(doc);
 const bot=doc.createElement("span");bot.className="loading-bot";bot.setAttribute("aria-hidden","true");bot.innerHTML=MARKUP;return bot;
}
const ownBot=element=>[...element.children].find(child=>child.classList.contains("loading-bot"));
function sync(element){
 const wanted=element.matches(TARGET),bot=ownBot(element);
 if(wanted&&!bot)element.prepend(loadingBot(element.ownerDocument));
 else if(!wanted&&bot)bot.remove();
}
function syncTree(node){
 if(node.nodeType!==1)return;
 if(node.matches(TARGET))sync(node);
 for(const element of node.querySelectorAll(TARGET))sync(element);
}
/** Adds the bot to current and future loading elements of the document. */
export function installLoadingBot(doc=document){
 if(!doc.body||doc.body.dataset.loadingBot==="installed")return;
 doc.body.dataset.loadingBot="installed";ensureStyle(doc);syncTree(doc.body);
 new MutationObserver(records=>{for(const record of records){
  if(record.type==="attributes")sync(record.target);
  else for(const node of record.addedNodes)syncTree(node);
 }}).observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class","data-loading"]});
}
// Loaded as <script type="module" src="/loading-bot.mjs?install"> it runs before the page's main module finishes loading.
if(typeof document!=="undefined"&&new URL(import.meta.url).searchParams.has("install")){
 if(document.body)installLoadingBot();else document.addEventListener("DOMContentLoaded",()=>installLoadingBot(),{once:true});
}
