; An update installs over the previous version and leaves files the new bundle no longer ships.
; Bundled datasets are replaced as a whole, so a dataset dropped from the release (for example
; aldy-cfatbjlc-v1 after v2 ships) does not stay behind and get copied into app data again.
!macro NSIS_HOOK_PREINSTALL
  RMDir /r "$INSTDIR\datasets"
!macroend
