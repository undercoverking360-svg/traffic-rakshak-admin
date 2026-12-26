// Google Drive API v3 + Google Identity Services (GIS) Client Helper

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'Traffic Rakshak Media';

export function loadGisScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve(true);
    const existing = document.querySelector('script[data-gis="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', reject);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gis = 'true';
    script.onload = () => resolve(true);
    script.onerror = () => reject(new Error('Failed to load Google Identity Services script'));
    document.head.appendChild(script);
  });
}

export async function requestDriveToken(clientId) {
  if (!clientId?.trim()) {
    throw new Error('Please enter your Google OAuth Client ID first.');
  }
  await loadGisScript();
  return new Promise((resolve, reject) => {
    try {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId.trim(),
        scope: DRIVE_SCOPE,
        callback: (resp) => {
          if (resp?.error) {
            reject(new Error(resp.error_description || resp.error));
          } else if (resp?.access_token) {
            resolve(resp.access_token);
          } else {
            reject(new Error('No Google Drive access token received.'));
          }
        },
      });
      tokenClient.requestAccessToken({ prompt: 'consent' });
    } catch (err) {
      reject(err);
    }
  });
}

async function getOrCreateAppFolder(accessToken) {
  const q = encodeURIComponent(
    `name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (searchRes.ok) {
    const json = await searchRes.json();
    if (json.files?.length > 0) return json.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) return null;
  const folder = await createRes.json();
  return folder.id;
}

/**
 * Uploads any File directly to Google Drive, sets public anyone:reader permission,
 * and returns clean URLs for images, videos, and PDFs.
 */
export async function uploadFileToDrive(file, accessToken, mediaKind = 'auto') {
  if (!accessToken) throw new Error('Google Drive not connected.');

  const folderId = await getOrCreateAppFolder(accessToken);
  const metadata = {
    name: `${Date.now()}-${file.name}`,
    ...(folderId ? { parents: [folderId] } : {}),
  };

  // Resumable upload works cleanly for both small PDFs/images and large HD videos
  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'application/octet-stream',
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`Drive upload init failed (${initRes.status}): ${errText}`);
  }

  const uploadLocation = initRes.headers.get('Location');
  if (!uploadLocation) throw new Error('Missing Google Drive upload session URL.');

  const uploadRes = await fetch(uploadLocation, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Drive upload failed (${uploadRes.status}): ${errText}`);
  }

  const uploaded = await uploadRes.json();
  const fileId = uploaded.id;

  // Set public read permission so all Traffic Rakshak users can view/stream it
  await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  });

  const isImg =
    mediaKind === 'image' || file.type.startsWith('image/');

  return {
    fileId,
    url: isImg
      ? `https://lh3.googleusercontent.com/d/${fileId}`
      : `https://drive.google.com/file/d/${fileId}/preview`,
    downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}`,
  };
}
