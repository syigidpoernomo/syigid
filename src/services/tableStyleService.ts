import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ORG_SCOPE } from './fullCloudSync';
import {
  sanitizeTableStyleConfig,
  saveTableStyleConfig,
  type TableStyleConfig,
} from '../utils/tableStyle';

export const TABLE_STYLE_DOC_PATH = 'publicConfig/tableStyle';

export function subscribePublicTableStyleConfig(
  onData: (config: TableStyleConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'publicConfig', 'tableStyle'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const clean = sanitizeTableStyleConfig(snap.data());
      saveTableStyleConfig(clean);
      onData(clean);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, TABLE_STYLE_DOC_PATH);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function savePublicTableStyleConfig(
  ownerUid: string,
  config: TableStyleConfig
): Promise<TableStyleConfig> {
  if (!ownerUid) {
    throw new Error('Silakan login dengan akun pemilik untuk menyimpan pengaturan tabel.');
  }
  const clean = sanitizeTableStyleConfig(config);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'publicConfig', 'tableStyle'), {
      id: 'tableStyle',
      headers: clean.headers,
      headerStyle: clean.headerStyle,
      bodyStyle: clean.bodyStyle,
      orgScope: ORG_SCOPE,
      updatedByUid: ownerUid,
      clientUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    saveTableStyleConfig(clean);
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, TABLE_STYLE_DOC_PATH);
    throw error;
  }
}
