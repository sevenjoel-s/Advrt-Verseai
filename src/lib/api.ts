import { auth } from './firebase.ts';
import { uploadUserFileToFirebase } from './storageRepo.ts';

type PaymentRequiredListener = (info: { message: string; balance?: number }) => void;

let paymentRequiredListener: PaymentRequiredListener | null = null;

export function registerPaymentRequiredListener(listener: PaymentRequiredListener | null): void {
  paymentRequiredListener = listener;
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const user = auth.currentUser;
  const headers = new Headers(options.headers || {});
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || `Request failed (${res.status})` };
  }

  if (!res.ok) {
    const parsed = data as { error?: string; balance?: number };
    const errMsg = parsed?.error || `Request failed with status ${res.status}`;
    if (res.status === 402 && paymentRequiredListener) {
      paymentRequiredListener({ message: errMsg, balance: parsed.balance });
    }
    throw new Error(errMsg);
  }
  return data as T;
}

export async function uploadMediaFile(
  file: File,
  category = 'studio'
): Promise<{
  filename: string;
  mimeType: string;
  bytes: number;
  url: string;
  storageUrl?: string;
  storagePath?: string;
  fileDocId?: string;
}> {
  const user = auth.currentUser;
  const headers = new Headers();
  if (user) {
    headers.set('Authorization', `Bearer ${await user.getIdToken()}`);
  }

  // Upload to Firebase Storage (user-uploads/{uid}/{fileName}) & save metadata in Firestore (users/{uid}/files/{fileId})
  let firebaseMeta: { downloadUrl: string; storagePath: string; id: string } | null = null;
  if (user && user.emailVerified) {
    try {
      const saved = await uploadUserFileToFirebase(file, { category });
      firebaseMeta = {
        downloadUrl: saved.downloadUrl,
        storagePath: saved.storagePath,
        id: saved.id,
      };
    } catch (storageErr) {
      console.warn('Firebase Storage upload skipped or pending console rules:', storageErr);
    }
  }

  // Also upload to backend endpoint so Gemini multimodal vision and FFmpeg can read bytes directly
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'File upload failed.');
  }
  return {
    ...data,
    storageUrl: firebaseMeta?.downloadUrl,
    storagePath: firebaseMeta?.storagePath,
    fileDocId: firebaseMeta?.id,
  };
}
