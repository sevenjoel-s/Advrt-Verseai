import { auth } from './firebase.ts';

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
    const errMsg =
      (data as { error?: string })?.error || `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function uploadMediaFile(file: File): Promise<{
  filename: string;
  mimeType: string;
  bytes: number;
  url: string;
}> {
  const user = auth.currentUser;
  const headers = new Headers();
  if (user) {
    headers.set('Authorization', `Bearer ${await user.getIdToken()}`);
  }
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
  return data;
}
