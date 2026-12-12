const CLIENT_ID_STORAGE_KEY = 'studynote_gdrive_client_id_v1';
const SESSION_STORAGE_KEY = 'studynote_gdrive_session_v1';
const LAST_SYNC_STORAGE_KEY = 'studynote_gdrive_last_sync_v1';

const DRIVE_SCOPES =
  'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export const DRIVE_BACKUP_FOLDER_NAME = 'StudyNote Book バックアップ';
export const DRIVE_LATEST_BACKUP_NAME = 'studynote-backup-latest.json';

export const MIME_FOLDER = 'application/vnd.google-apps.folder';
export const MIME_PDF = 'application/pdf';
export const MIME_GOOGLE_DOC = 'application/vnd.google-apps.document';
export const MIME_GOOGLE_SLIDES = 'application/vnd.google-apps.presentation';
export const SUPPORTED_IMAGE_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type DriveFileCategory = 'all' | 'pdf' | 'image' | 'gdoc';

export interface DriveSession {
  accessToken: string;
  expiresAt: number;
  userName: string;
  userEmail: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
}

export class DriveAuthExpiredError extends Error {
  constructor(
    message = 'Google ドライブの認証期限が切れました。再度ログインしてください。',
  ) {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleIdentityGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (resp: GisTokenResponse) => void;
        error_callback?: (err: { type?: string; message?: string }) => void;
      }) => GisTokenClient;
      revoke?: (token: string, done?: () => void) => void;
    };
  };
}

function getGoogleGlobal(): GoogleIdentityGlobal | undefined {
  return (window as unknown as { google?: GoogleIdentityGlobal }).google;
}

export function getEnvGoogleClientId(): string {
  const envVal = (import.meta.env as Record<string, string | undefined>)
    .VITE_GOOGLE_CLIENT_ID;
  return typeof envVal === 'string' ? envVal.trim() : '';
}

export function getStoredGoogleClientId(): string {
  try {
    const saved = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // ignore
  }
  return getEnvGoogleClientId();
}

export function saveGoogleClientId(clientId: string): void {
  const cleaned = clientId.trim();
  try {
    if (cleaned) {
      window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function getStoredDriveSession(): DriveSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DriveSession;
    if (
      !parsed ||
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }
    // 有効期限1分前には期限切れ扱い
    if (Date.now() >= parsed.expiresAt - 60_000) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveDriveSession(session: DriveSession | null): void {
  try {
    if (session) {
      window.sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify(session),
      );
    } else {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function getLastDriveSyncAt(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

export function setLastDriveSyncAt(timestamp: number): void {
  try {
    window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, String(timestamp));
  } catch {
    // ignore
  }
}

let gisLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (getGoogleGlobal()?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`,
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(
            new Error(
              'Google 認証スクリプトの読み込みに失敗しました。インターネット接続を確認してください。',
            ),
          );
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new Error(
          'Google 認証スクリプトの読み込みに失敗しました。オフライン環境では利用できません。',
        ),
      );
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    saveDriveSession(null);
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    let detail = '';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      detail = json.error?.message ? ` (${json.error.message})` : '';
    } catch {
      // ignore
    }
    throw new Error(`Google ドライブ API エラー: HTTP ${res.status}${detail}`);
  }
  return res;
}

export async function signInWithGoogleDrive(
  clientId: string,
): Promise<DriveSession> {
  const cleaned = clientId.trim();
  if (!cleaned) {
    throw new Error('OAuth クライアントIDを設定してください。');
  }

  await loadGoogleIdentityScript();
  const oauth2 = getGoogleGlobal()?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google 認証クライアントの初期化に失敗しました。');
  }

  const tokenResp = await new Promise<GisTokenResponse>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: cleaned,
      scope: DRIVE_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(
              resp.error_description ||
                resp.error ||
                'Google ログインがキャンセルまたは拒否されました。',
            ),
          );
          return;
        }
        resolve(resp);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.message ||
              (err.type === 'popup_closed'
                ? 'ログイン画面が閉じられました。'
                : 'ポップアップがブロックされました。ブラウザ設定をご確認ください。'),
          ),
        );
      },
    });
    client.requestAccessToken({ prompt: '' });
  });

  const accessToken = tokenResp.access_token!;
  const expiresInSec = Number(tokenResp.expires_in ?? 3600);
  const expiresAt = Date.now() + expiresInSec * 1000;

  let userName = 'Google アカウント';
  let userEmail = '';
  try {
    const aboutRes = await driveFetch(
      `${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress)`,
      accessToken,
    );
    const aboutJson = (await aboutRes.json()) as {
      user?: { displayName?: string; emailAddress?: string };
    };
    if (aboutJson.user?.displayName) userName = aboutJson.user.displayName;
    if (aboutJson.user?.emailAddress) userEmail = aboutJson.user.emailAddress;
  } catch {
    // ユーザー情報の取得に失敗してもトークン自体は有効
  }

  const session: DriveSession = {
    accessToken,
    expiresAt,
    userName,
    userEmail,
  };
  saveDriveSession(session);
  return session;
}

export function signOutGoogleDrive(session: DriveSession | null): void {
  saveDriveSession(null);
  if (!session?.accessToken) return;
  try {
    getGoogleGlobal()?.accounts?.oauth2?.revoke?.(session.accessToken);
  } catch {
    // ignore
  }
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function isSupportedDriveFile(item: DriveFileItem): boolean {
  if (item.mimeType === MIME_PDF) return true;
  if (item.mimeType === MIME_GOOGLE_DOC) return true;
  if (item.mimeType === MIME_GOOGLE_SLIDES) return true;
  return (SUPPORTED_IMAGE_MIMES as readonly string[]).includes(item.mimeType);
}

/**
 * マイドライブ／指定フォルダ内のフォルダ＋対応ファイル一覧を取得する
 */
export async function listDriveItems({
  accessToken,
  folderId,
  query,
  category,
}: {
  accessToken: string;
  folderId: string;
  query: string;
  category: DriveFileCategory;
}): Promise<DriveFileItem[]> {
  const trimmedQ = query.trim();

  const fileMimeClause = (() => {
    if (category === 'pdf') return `mimeType = '${MIME_PDF}'`;
    if (category === 'image') {
      return `(${SUPPORTED_IMAGE_MIMES.map((m) => `mimeType = '${m}'`).join(' or ')})`;
    }
    if (category === 'gdoc') {
      return `(mimeType = '${MIME_GOOGLE_DOC}' or mimeType = '${MIME_GOOGLE_SLIDES}')`;
    }
    return `(mimeType = '${MIME_PDF}' or mimeType = '${MIME_GOOGLE_DOC}' or mimeType = '${MIME_GOOGLE_SLIDES}' or ${SUPPORTED_IMAGE_MIMES.map((m) => `mimeType = '${m}'`).join(' or ')})`;
  })();

  const clauses: string[] = ['trashed = false'];
  if (trimmedQ) {
    clauses.push(`name contains '${escapeDriveQueryValue(trimmedQ)}'`);
    clauses.push(`(mimeType = '${MIME_FOLDER}' or ${fileMimeClause})`);
  } else {
    clauses.push(`'${escapeDriveQueryValue(folderId)}' in parents`);
    clauses.push(`(mimeType = '${MIME_FOLDER}' or ${fileMimeClause})`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id,name,mimeType,size,modifiedTime)',
    orderBy: 'folder,modifiedTime desc',
    pageSize: '80',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    accessToken,
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files ?? [];
}

/**
 * GoogleドライブのPDF・画像・Googleドキュメント/スライドをダウンロードして File に変換する
 */
export async function downloadDriveItemAsFile(
  accessToken: string,
  item: DriveFileItem,
): Promise<File> {
  const isGoogleWorkspaceDoc =
    item.mimeType === MIME_GOOGLE_DOC || item.mimeType === MIME_GOOGLE_SLIDES;

  const url = isGoogleWorkspaceDoc
    ? `${DRIVE_API_BASE}/files/${encodeURIComponent(item.id)}/export?mimeType=application/pdf`
    : `${DRIVE_API_BASE}/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true`;

  const res = await driveFetch(url, accessToken);
  const blob = await res.blob();
  const outMime = isGoogleWorkspaceDoc
    ? MIME_PDF
    : item.mimeType || blob.type || MIME_PDF;
  const outName = isGoogleWorkspaceDoc
    ? item.name.toLowerCase().endsWith('.pdf')
      ? item.name
      : `${item.name}.pdf`
    : item.name;

  return new File([blob], outName, { type: outMime });
}

async function findBackupFolderId(accessToken: string): Promise<string | null> {
  const params = new URLSearchParams({
    q: `trashed = false and mimeType = '${MIME_FOLDER}' and name = '${escapeDriveQueryValue(DRIVE_BACKUP_FOLDER_NAME)}'`,
    fields: 'files(id,name)',
    pageSize: '5',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    accessToken,
  );
  const json = (await res.json()) as { files?: Array<{ id: string }> };
  return json.files?.[0]?.id ?? null;
}

async function findOrCreateBackupFolderId(accessToken: string): Promise<string> {
  const existing = await findBackupFolderId(accessToken);
  if (existing) return existing;

  const res = await driveFetch(`${DRIVE_API_BASE}/files`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: DRIVE_BACKUP_FOLDER_NAME,
      mimeType: MIME_FOLDER,
    }),
  });
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function listDriveBackups(
  accessToken: string,
): Promise<DriveFileItem[]> {
  const folderId = await findBackupFolderId(accessToken);
  if (!folderId) return [];

  const params = new URLSearchParams({
    q: `trashed = false and '${escapeDriveQueryValue(folderId)}' in parents and mimeType != '${MIME_FOLDER}'`,
    fields: 'files(id,name,mimeType,size,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '30',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    accessToken,
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return (data.files ?? []).filter((f) =>
    f.name.toLowerCase().endsWith('.json'),
  );
}

function buildTimestampedBackupName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `studynote-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

export async function uploadBackupToDrive(
  accessToken: string,
  jsonText: string,
  options?: { createSnapshot?: boolean },
): Promise<DriveFileItem> {
  const folderId = await findOrCreateBackupFolderId(accessToken);
  const createSnapshot = Boolean(options?.createSnapshot);
  const targetName = createSnapshot
    ? buildTimestampedBackupName()
    : DRIVE_LATEST_BACKUP_NAME;

  let existingFileId: string | null = null;
  if (!createSnapshot) {
    const params = new URLSearchParams({
      q: `trashed = false and '${escapeDriveQueryValue(folderId)}' in parents and name = '${escapeDriveQueryValue(targetName)}'`,
      fields: 'files(id)',
      pageSize: '1',
    });
    const listRes = await driveFetch(
      `${DRIVE_API_BASE}/files?${params.toString()}`,
      accessToken,
    );
    const listJson = (await listRes.json()) as {
      files?: Array<{ id: string }>;
    };
    existingFileId = listJson.files?.[0]?.id ?? null;
  }

  const boundary = `studynote_boundary_${Date.now().toString(36)}`;
  const metadata = existingFileId
    ? { name: targetName, mimeType: 'application/json' }
    : {
        name: targetName,
        mimeType: 'application/json',
        parents: [folderId],
      };

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonText,
    `--${boundary}--`,
    '',
  ].join('\r\n');

  const uploadUrl = existingFileId
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime`;

  const uploadRes = await driveFetch(uploadUrl, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  const saved = (await uploadRes.json()) as DriveFileItem;
  setLastDriveSyncAt(Date.now());
  return saved;
}

export async function downloadBackupTextFromDrive(
  accessToken: string,
  fileId: string,
): Promise<string> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken,
  );
  return res.text();
}
