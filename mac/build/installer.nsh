; Installs WinFsp together with Tele2Drive (required for the drive to accept files over 50 MB).
; Only installs when missing. Windows asks for administrator permission for WinFsp.
!macro customInstall
  IfFileExists "$PROGRAMFILES32\WinFsp\bin\winfsp-x64.dll" teledisco_winfsp_ok 0
  IfFileExists "$PROGRAMFILES64\WinFsp\bin\winfsp-x64.dll" teledisco_winfsp_ok 0
  IfFileExists "$INSTDIR\resources\vendor\winfsp.msi" 0 teledisco_winfsp_ok
    DetailPrint "Installing WinFsp (drive component)..."
    ExecWait '"$SYSDIR\msiexec.exe" /i "$INSTDIR\resources\vendor\winfsp.msi" /passive /norestart' $0
    DetailPrint "WinFsp: exit code $0"
  teledisco_winfsp_ok:
!macroend

; Uninstall: remove every folder Tele2Drive created so a fresh install starts clean
; (asks for api_id/api_hash and logs in again). WinFsp stays: it is a system component.
; Skipped while installing an update over the current version (${isUpdated}): data must survive.
!macro customUnInstall
  ${ifNot} ${isUpdated}
  ; "Start with Windows" entries (personal and public builds).
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.dimzfrantic.tele2drive"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.dimzfrantic.tele2drive.public"

  ; Data folder of the build being uninstalled (public uses a separate folder).
  StrCpy $R0 "$APPDATA\tele2drive"
  IfFileExists "$INSTDIR\Tele2Drive Public.exe" 0 teledisco_dados_ok
    StrCpy $R0 "$APPDATA\tele2drive-public"
  teledisco_dados_ok:

  ; Custom upload cache folder chosen by the user. Only delete it when it carries our marker
  ; file, so a wrong path in the config can never wipe another folder.
  IfFileExists "$R0\dados\pasta-cache.txt" 0 teledisco_sem_cache
    FileOpen $0 "$R0\dados\pasta-cache.txt" r
    FileRead $0 $1
    FileClose $0
    IfFileExists "$1\.tele2drive-cache" 0 teledisco_sem_cache
      DetailPrint "Removing Tele2Drive cache folder: $1"
      RMDir /r "$1"
  teledisco_sem_cache:

  DetailPrint "Removing Tele2Drive settings, login session and cache..."
  RMDir /r "$R0"
  RMDir /r "$LOCALAPPDATA\tele2drive-updater"
  ${endif}
!macroend
