; Preserve runtime config (settings.json lives in $INSTDIR) across reinstalls:
; the one-click installer wipes the app directory before copying new files,
; so back it up in customInit and restore it in customInstall.
; Plain core NSIS instructions only (IfFileExists/CopyFiles/Delete).
!macro customInit
  IfFileExists "$INSTDIR\settings.json" 0 +2
    CopyFiles /SILENT "$INSTDIR\settings.json" "$TEMP\simple-clock-settings-backup.json"
!macroend
!macro customInstall
  IfFileExists "$TEMP\simple-clock-settings-backup.json" 0 +3
    CopyFiles /SILENT "$TEMP\simple-clock-settings-backup.json" "$INSTDIR\settings.json"
    Delete "$TEMP\simple-clock-settings-backup.json"
!macroend
