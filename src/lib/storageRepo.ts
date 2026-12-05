import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase.ts';

export interface UserFileDoc {
  id: string;
  userId: string;
  fileName: string;
  storagePath: string;
  downloadUrl: string;
  mimeType: string;
  bytes: number;
  category?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

function makeFileId(): string {
  return `file_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.slice(0, 140) || 'asset.bin';
}

export async function uploadUserFileToFirebase(
  file: File,
  options?: {
    category?: string;
    onProgress?: (percent: number) => void;
  }
): Promise<UserFileDoc> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified sign-in is required to upload files to cloud storage.');
  }

  const uid = user.uid;
  const safeName = `${Date.now()}_${sanitizeFileName(file.name)}`;
  const storagePath = `user-uploads/${uid}/${safeName}`;
  const storageRef = ref(storage, storagePath);

  const downloadUrl = await new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'application/octet-stream',
    });
    task.on(
      'state_changed',
      (snap) => {
        if (options?.onProgress && snap.totalBytes > 0) {
          options.onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (error) => reject(error),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });

  const fileId = makeFileId();
  const docPath = `users/${uid}/files/${fileId}`;
  const metadata = {
    userId: uid,
    fileName: file.name.slice(0, 240),
    storagePath,
    downloadUrl: downloadUrl.slice(0, 2000),
    mimeType: (file.type || 'application/octet-stream').slice(0, 120),
    bytes: file.size,
    category: (options?.category || 'upload').slice(0, 40),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'files', fileId), metadata);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }

  return {
    id: fileId,
    userId: uid,
    fileName: metadata.fileName,
    storagePath: metadata.storagePath,
    downloadUrl: metadata.downloadUrl,
    mimeType: metadata.mimeType,
    bytes: metadata.bytes,
    category: metadata.category,
  };
}

export function subscribeUserFiles(
  uid: string,
  onData: (files: UserFileDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/files`;
  const q = query(
    collection(db, 'users', uid, 'files'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserFileDoc, 'id'>) })));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function deleteUserFileFromFirebase(
  uid: string,
  fileId: string,
  storagePath: string
): Promise<void> {
  if (storagePath) {
    try {
      await deleteObject(ref(storage, storagePath));
    } catch {
      // Ignore if object was already removed in Storage
    }
  }
  const docPath = `users/${uid}/files/${fileId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'files', fileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}
