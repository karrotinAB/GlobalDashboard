import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import { getFunctions } from 'firebase/functions';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

// 웹 앱 설정값: 브라우저에 그대로 내려가는 공개용 값 (보안은 firestore.rules + 로그인으로 지킴)
export const firebaseConfig = {
  apiKey: 'AIzaSyDSM1YEHCyjuEfhKH3NY-_i1ppDoHo-QOQ',
  authDomain: 'global-dash-1d62d.firebaseapp.com',
  projectId: 'global-dash-1d62d',
  storageBucket: 'global-dash-1d62d.firebasestorage.app',
  messagingSenderId: '231493716635',
  appId: '1:231493716635:web:b3eb3695cb10dbdd3ad43e',
};

export const app = initializeApp(firebaseConfig);
// Realtime Database ('보는 중' 표시 전용 · 읽기 횟수가 아니라 데이터 양으로 계산해서 사실상 무료)
//   Firebase 콘솔 › Realtime Database 에서 만든 뒤 나오는 주소를 넣으면 켜짐 (비어 있으면 Firestore 로)
export const RTDB_URL = 'https://global-dash-1d62d-default-rtdb.asia-southeast1.firebasedatabase.app';
export const auth = getAuth(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, 'asia-northeast3');
// 오프라인 캐시: 새로고침해도 읽기 횟수를 아끼고, 여러 탭에서 같이 씀
export const db = initializeFirestore(app, {
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
