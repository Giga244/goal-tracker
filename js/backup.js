// Saving a backup file with everything in the app.

import { exportText, setSetting } from './store.js';
import { todayKey } from './dates.js';
import { isIOS, toast } from './util.js';

export async function saveBackup() {
  const name = `goal-tracker-backup-${todayKey()}.json`;
  const file = new File([exportText()], name, { type: 'application/json' });

  // On the iPhone the share sheet is the reliable way to save a file ("Save to Files").
  if (isIOS() && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      setSetting('lastBackup', todayKey());
      toast('Backup saved');
    } catch (err) {
      if (err.name !== 'AbortError') toast('Could not save the backup');
    }
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  setSetting('lastBackup', todayKey());
  toast('Backup saved to your downloads');
}
