// 광장 쪽지: 내가 아직 안 읽은 쪽지 수 (홈 해파리 옆 빨간 점)
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

export function useUnreadNotes(email?: string): number {
  const [n, setN] = useState(0);
  const me = (email ?? '').toLowerCase();
  useEffect(() => {
    if (DATA_MODE === 'local' || !me) return setN(0);
    return onSnapshot(
      query(collection(db, 'plazaNotes'), where('to', '==', me)),
      (snap) => setN(snap.docs.filter((d) => !d.get('read')).length),
      () => setN(0),
    );
  }, [me]);
  return n;
}
