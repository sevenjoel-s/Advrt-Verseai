import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') return Date.parse(val) || 0;
  if (typeof val === 'object' && val !== null) {
    const maybe = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  }
  return 0;
}

function sanitizeUrlField(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed || (trimmed.startsWith('data:') && trimmed.length > 2000)) {
    return undefined;
  }
  return trimmed.slice(0, 2000);
}

export type ProjectType =
  | 'video'
  | 'image'
  | 'poster'
  | 'banner'
  | 'logo'
  | 'product_ad'
  | 'social_ad'
  | 'script'
  | 'voiceover'
  | 'music'
  | 'campaign';

export type ProjectStatus =
  | 'draft'
  | 'queued'
  | 'preparing_script'
  | 'creating_storyboard'
  | 'generating_scenes'
  | 'producing_voiceover'
  | 'editing_video'
  | 'rendering'
  | 'completed'
  | 'failed';

export interface ProjectDoc {
  id: string;
  userId: string;
  title: string;
  type: ProjectType;
  status: ProjectStatus;
  targetDurationSeconds?: number;
  actualDurationSeconds?: number;
  jobId?: string;
  aspectRatio?: string;
  style?: string;
  thumbnailUrl?: string;
  outputUrl?: string;
  summary?: string;
  payload?: Record<string, unknown>;
  creditCost?: number;
  isFavorite: boolean;
  isArchived: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BrandKitDoc {
  id: string;
  userId: string;
  businessName: string;
  tagline?: string;
  description?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontDisplay?: string;
  fontBody?: string;
  logoUrl?: string;
  website?: string;
  contactEmail?: string;
  socialHandle?: string;
  guidelines?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TemplateDoc {
  id: string;
  title: string;
  category: string;
  type: 'video' | 'image' | 'poster' | 'banner' | 'logo' | 'social_ad' | 'campaign';
  aspectRatio?: string;
  durationSeconds?: number;
  previewImageUrl?: string;
  description: string;
  priceCredits: number;
  creatorName: string;
  creatorId?: string;
  downloadsCount?: number;
  rating?: number;
  promptSeed?: string;
  isPublished: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportTicketDoc {
  id: string;
  userId: string;
  userEmail: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

function makeDocId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function ensureUserProfileDoc(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
}): Promise<{ role: 'user' | 'admin'; displayName: string; companyName?: string }> {
  const path = `users/${params.uid}`;
  const ref = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: params.uid,
        email: params.email.slice(0, 254),
        displayName: (params.displayName || 'Creator').slice(0, 120),
        photoUrl: (params.photoUrl || '').slice(0, 1000),
        role: 'user' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return { role: 'user', displayName: payload.displayName };
    }
    const data = snap.data();
    return {
      role: data.role === 'admin' ? 'admin' : 'user',
      displayName: String(data.displayName || params.displayName || 'Creator'),
      companyName: data.companyName ? String(data.companyName) : undefined,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfileDoc(
  uid: string,
  updates: { displayName: string; companyName?: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 120),
      companyName: (updates.companyName ?? '').trim().slice(0, 140),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeUserProjects(
  uid: string,
  onData: (projects: ProjectDoc[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'projects'),
    where('userId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectDoc, 'id'>) }))
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
  );
}

export async function saveProjectDoc(
  input: Omit<ProjectDoc, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  mode: 'upsert' | 'create' = 'upsert'
): Promise<string> {
  const id = input.id || makeDocId('proj');
  const path = `projects/${id}`;
  const safeTitle = (input.title || 'Untitled Project').trim().slice(0, 160) || 'Untitled Project';
  const safeThumb = sanitizeUrlField(input.thumbnailUrl);
  const safeOutput = sanitizeUrlField(input.outputUrl);
  const safeSummary = input.summary ? input.summary.trim().slice(0, 2000) : undefined;

  try {
    const ref = doc(db, 'projects', id);
    const snap = mode === 'create' || !input.id ? null : await getDoc(ref);
    if (snap && snap.exists()) {
      await updateDoc(ref, {
        title: safeTitle,
        status: input.status,
        ...(typeof input.actualDurationSeconds === 'number'
          ? { actualDurationSeconds: input.actualDurationSeconds }
          : {}),
        ...(input.jobId ? { jobId: input.jobId.slice(0, 128) } : {}),
        ...(input.aspectRatio ? { aspectRatio: input.aspectRatio.slice(0, 20) } : {}),
        ...(input.style ? { style: input.style.slice(0, 80) } : {}),
        ...(safeThumb ? { thumbnailUrl: safeThumb } : {}),
        ...(safeOutput ? { outputUrl: safeOutput } : {}),
        ...(safeSummary ? { summary: safeSummary } : {}),
        ...(input.payload ? { payload: input.payload } : {}),
        ...(typeof input.creditCost === 'number' ? { creditCost: input.creditCost } : {}),
        isFavorite: Boolean(input.isFavorite),
        isArchived: Boolean(input.isArchived),
        updatedAt: serverTimestamp(),
      });
    } else {
      const docData: Record<string, unknown> = {
        userId: input.userId,
        title: safeTitle,
        type: input.type,
        status: input.status,
        isFavorite: Boolean(input.isFavorite),
        isArchived: Boolean(input.isArchived),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof input.targetDurationSeconds === 'number') {
        docData.targetDurationSeconds = input.targetDurationSeconds;
      }
      if (typeof input.actualDurationSeconds === 'number') {
        docData.actualDurationSeconds = input.actualDurationSeconds;
      }
      if (input.jobId) docData.jobId = input.jobId.slice(0, 128);
      if (input.aspectRatio) docData.aspectRatio = input.aspectRatio.slice(0, 20);
      if (input.style) docData.style = input.style.slice(0, 80);
      if (safeThumb) docData.thumbnailUrl = safeThumb;
      if (safeOutput) docData.outputUrl = safeOutput;
      if (safeSummary) docData.summary = safeSummary;
      if (input.payload) docData.payload = input.payload;
      if (typeof input.creditCost === 'number') docData.creditCost = input.creditCost;
      await setDoc(ref, docData);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function patchProjectDoc(
  projectId: string,
  patch: Partial<
    Pick<
      ProjectDoc,
      | 'title'
      | 'status'
      | 'actualDurationSeconds'
      | 'thumbnailUrl'
      | 'outputUrl'
      | 'summary'
      | 'payload'
      | 'isFavorite'
      | 'isArchived'
    >
  >
): Promise<void> {
  const path = `projects/${projectId}`;
  const cleanPatch: Record<string, unknown> = { ...patch };
  if (typeof patch.title === 'string') {
    cleanPatch.title = patch.title.trim().slice(0, 160) || 'Untitled Project';
  }
  if (typeof patch.summary === 'string') {
    cleanPatch.summary = patch.summary.trim().slice(0, 2000);
  }
  if (typeof patch.thumbnailUrl === 'string') {
    const u = sanitizeUrlField(patch.thumbnailUrl);
    if (u) cleanPatch.thumbnailUrl = u;
    else delete cleanPatch.thumbnailUrl;
  }
  if (typeof patch.outputUrl === 'string') {
    const u = sanitizeUrlField(patch.outputUrl);
    if (u) cleanPatch.outputUrl = u;
    else delete cleanPatch.outputUrl;
  }
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      ...cleanPatch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProjectDoc(projectId: string): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeUserBrandKits(
  uid: string,
  onData: (kits: BrandKitDoc[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'brandKits'),
    where('userId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<BrandKitDoc, 'id'>) }))
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'brandKits')
  );
}

export async function saveBrandKitDoc(
  input: Omit<BrandKitDoc, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = input.id || makeDocId('kit');
  const path = `brandKits/${id}`;
  try {
    const ref = doc(db, 'brandKits', id);
    const snap = input.id ? await getDoc(ref) : null;
    const fields = {
      businessName: input.businessName.slice(0, 140),
      tagline: (input.tagline ?? '').slice(0, 200),
      description: (input.description ?? '').slice(0, 2000),
      primaryColor: (input.primaryColor || '#0B2D6B').slice(0, 20),
      secondaryColor: (input.secondaryColor || '#1E90FF').slice(0, 20),
      accentColor: (input.accentColor || '#F4B400').slice(0, 20),
      fontDisplay: (input.fontDisplay || 'Plus Jakarta Sans').slice(0, 80),
      fontBody: (input.fontBody || 'DM Sans').slice(0, 80),
      logoUrl: (input.logoUrl ?? '').slice(0, 2000),
      website: (input.website ?? '').slice(0, 500),
      contactEmail: (input.contactEmail ?? '').slice(0, 254),
      socialHandle: (input.socialHandle ?? '').slice(0, 120),
      guidelines: (input.guidelines ?? '').slice(0, 3000),
    };
    if (snap && snap.exists()) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        userId: input.userId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteBrandKitDoc(kitId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'brandKits', kitId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `brandKits/${kitId}`);
  }
}

export async function fetchPublishedTemplates(): Promise<TemplateDoc[]> {
  try {
    const q = query(collection(db, 'templates'), where('isPublished', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TemplateDoc, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'templates');
  }
}

export async function saveTemplateDocAdmin(
  input: Omit<TemplateDoc, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = input.id || makeDocId('tmpl');
  try {
    const ref = doc(db, 'templates', id);
    const snap = input.id ? await getDoc(ref) : null;
    const fields = {
      title: input.title.slice(0, 140),
      category: input.category.slice(0, 60),
      type: input.type,
      aspectRatio: (input.aspectRatio || '16:9').slice(0, 20),
      durationSeconds: Number(input.durationSeconds || 60),
      previewImageUrl: (input.previewImageUrl || '').slice(0, 2000),
      description: input.description.slice(0, 1000),
      priceCredits: Number(input.priceCredits || 0),
      creatorName: input.creatorName.slice(0, 120),
      downloadsCount: Number(input.downloadsCount || 0),
      rating: Number(input.rating || 5),
      promptSeed: (input.promptSeed || '').slice(0, 2000),
      isPublished: Boolean(input.isPublished),
      updatedAt: serverTimestamp(),
    };
    if (snap && snap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `templates/${id}`);
  }
}

export function subscribeUserSupportTickets(
  uid: string,
  isAdmin: boolean,
  onData: (tickets: SupportTicketDoc[]) => void
): Unsubscribe {
  const q = isAdmin
    ? query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc'), limit(100))
    : query(
        collection(db, 'supportTickets'),
        where('userId', '==', uid),
        limit(100)
      );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicketDoc, 'id'>) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'supportTickets')
  );
}

export async function createSupportTicketDoc(input: {
  userId: string;
  userEmail: string;
  subject: string;
  message: string;
}): Promise<string> {
  const id = makeDocId('tkt');
  try {
    await setDoc(doc(db, 'supportTickets', id), {
      userId: input.userId,
      userEmail: input.userEmail.slice(0, 254),
      subject: input.subject.slice(0, 160),
      message: input.message.slice(0, 3000),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `supportTickets/${id}`);
  }
}

export async function updateSupportTicketAdmin(
  ticketId: string,
  patch: { status: 'open' | 'in_progress' | 'resolved'; adminNotes?: string }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'supportTickets', ticketId), {
      status: patch.status,
      ...(patch.adminNotes ? { adminNotes: patch.adminNotes.slice(0, 2000) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supportTickets/${ticketId}`);
  }
}
