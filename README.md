# World Tab

A Chrome new-tab extension (Manifest V3) with:

- **World clocks** across the top: analog and digital, searchable time zones, drag to reorder.
- **Grouped bookmarks** below, with drag and drop, Chrome bookmark import and an open-tabs side panel.
- **Spaces**: separate clocks, bookmarks, notes and wallpaper for work, personal and so on.
- **Floating sticky notes**: text or checklist, optional due time with a desktop reminder.
- **Backups**: automatic daily or weekly JSON backups to `Downloads/WorldTab-Backups`, plus manual export and import.

All data stays on your device in `chrome.storage.local`. Nothing is sent anywhere.

## Install (unpacked)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.
3. Open a new tab.

The `key` in `manifest.json` is the public key that keeps the extension ID stable if you move the folder.

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension manifest and permissions |
| `newtab.html`, `newtab.css`, `newtab.js` | The new tab page |
| `notes.js` | Floating sticky notes |
| `tz-data.js` | Time zone search keywords |
| `background.js` | Backups and note reminders (alarms and notifications) |
| `icons/` | Extension icons |
