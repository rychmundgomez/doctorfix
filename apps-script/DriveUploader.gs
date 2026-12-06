/**
 * DoctorFix photo storage. Saves pictures into your Google Drive:
 *   DoctorFix Photos / Profile pictures | Before photos | After photos | Other photos
 *
 * Setup (once):
 *  1. script.google.com -> New project -> paste this file.
 *  2. Project Settings -> Script properties -> add  SECRET  = a long random text (keep it private).
 *  3. Deploy -> New deployment -> type "Web app" -> Execute as: Me -> Who has access: Anyone -> Deploy. Authorise when asked.
 *  4. Copy the Web app URL. In Cloudflare Pages -> Settings -> Variables and Secrets add:
 *       DRIVE_UPLOAD_URL    = the Web app URL
 *       DRIVE_UPLOAD_SECRET = the same text as SECRET
 *  5. Redeploy the site. Without these two variables, photos stay inside the Google Sheet.
 */
const ROOT_NAME = 'DoctorFix Photos';
const FOLDERS = ['Profile pictures', 'Before photos', 'After photos', 'Other photos'];

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function folder_(name) {
  if (FOLDERS.indexOf(name) < 0) name = 'Other photos';
  const roots = DriveApp.getFoldersByName(ROOT_NAME);
  const root = roots.hasNext() ? roots.next() : DriveApp.createFolder(ROOT_NAME);
  const subs = root.getFoldersByName(name);
  return subs.hasNext() ? subs.next() : root.createFolder(name);
}

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    if (!b.secret || b.secret !== PropertiesService.getScriptProperties().getProperty('SECRET')) return out_({ ok: false, error: 'denied' });
    if (b.action === 'save') {
      const blob = Utilities.newBlob(Utilities.base64Decode(b.base64), 'image/jpeg', String(b.name || 'photo.jpg'));
      const f = folder_(b.folder).createFile(blob);
      return out_({ ok: true, id: f.getId(), url: f.getUrl() });
    }
    if (b.action === 'get') {
      const f = DriveApp.getFileById(String(b.id));
      return out_({ ok: true, base64: Utilities.base64Encode(f.getBlob().getBytes()) });
    }
    if (b.action === 'remove') {
      DriveApp.getFileById(String(b.id)).setTrashed(true);
      return out_({ ok: true });
    }
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}
