/* =====================================================================
   Firebase 設定（手機 ↔ 電腦即時同步）
   - 到 Firebase 主控台 → 專案設定 → 一般 → 你的應用程式（網頁）→ SDK 設定，
     把 firebaseConfig 的內容貼到下面。
   - 留空（null）時，系統自動改回「只存在本機瀏覽器」模式。
   - 這些值本來就會出現在前端網頁裡，不是密碼；安全性靠資料庫規則控管。
   ===================================================================== */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDj9sY534flr2vLUZ1ev3RoJlVukMP1jKs",
  authDomain: "liqiao-mes-demo.firebaseapp.com",
  databaseURL: "https://liqiao-mes-demo-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "liqiao-mes-demo",
  storageBucket: "liqiao-mes-demo.firebasestorage.app",
  messagingSenderId: "1086328652965",
  appId: "1:1086328652965:web:cd4c1155fbed283484b94c"
};
/* 範例：
window.FIREBASE_CONFIG = {
  apiKey: "AIza....",
  authDomain: "你的專案.firebaseapp.com",
  databaseURL: "https://你的專案-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "你的專案",
  storageBucket: "你的專案.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};
*/

// 資料放在資料庫的哪個位置。想同時跑兩組互不干擾的 Demo，網址加 ?room=名稱 即可。
window.FIREBASE_ROOM = (new URLSearchParams(location.search).get('room') || 'demo').replace(/[^\w-]/g, '');
