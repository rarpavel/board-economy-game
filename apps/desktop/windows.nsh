; Back from Google in the player's browser: `com.ralevio.rollisle://signin?…` opens the app (main.cjs). Everything after
; `--` is an argument and never a switch for Electron, whatever a page puts in the address.
!macro customInstall
  WriteRegStr HKCU "Software\Classes\com.ralevio.rollisle" "" "URL:Rollisle sign-in"
  WriteRegStr HKCU "Software\Classes\com.ralevio.rollisle" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\com.ralevio.rollisle\DefaultIcon" "" "$appExe,0"
  WriteRegStr HKCU "Software\Classes\com.ralevio.rollisle\shell\open\command" "" '"$appExe" "--" "%1"'
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\com.ralevio.rollisle"
  ${endIf}
!macroend
