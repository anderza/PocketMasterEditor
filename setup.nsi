Unicode true
Name "Pocket Master Editor"
OutFile "../Pocket-Master-Editor-Setup-1.0.3-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Pocket Master Editor"
InstallDirRegKey HKCU "Software\Pocket Master Editor" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "1.0.3.0"
VIAddVersionKey "ProductName" "Pocket Master Editor"
VIAddVersionKey "FileDescription" "Pocket Master Editor Setup"
VIAddVersionKey "FileVersion" "1.0.3"
VIAddVersionKey "LegalCopyright" "Pocket Master Editor"
!include "MUI2.nsh"
!define MUI_ICON "app\web\app-icon.ico"
!define MUI_UNICON "app\web\app-icon.ico"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Pocket Master Editor 1.0.3.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"
Section "Pocket Master Editor"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "Pocket Master Editor 1.0.3.exe"
  File "Pocket-Master-Editor-Source.zip"
  File "app\web\GPL-3.0.txt"
  Delete "$INSTDIR\Pocket Master Editor 1.0.2.exe"
  Delete "$INSTDIR\Pocket Master Editor 1.0.1.exe"
  Delete "$INSTDIR\Pocket Master Editor.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Pocket Master Editor"
  CreateShortCut "$SMPROGRAMS\Pocket Master Editor\Pocket Master Editor.lnk" "$INSTDIR\Pocket Master Editor 1.0.3.exe" "" "$INSTDIR\Pocket Master Editor 1.0.3.exe" 0
  ExecWait '"$INSTDIR\Pocket Master Editor 1.0.3.exe" --shortcut-icon "$SMPROGRAMS\Pocket Master Editor\Pocket Master Editor.lnk"'
  CreateShortCut "$DESKTOP\Pocket Master Editor.lnk" "$INSTDIR\Pocket Master Editor 1.0.3.exe" "" "$INSTDIR\Pocket Master Editor 1.0.3.exe" 0
  ExecWait '"$INSTDIR\Pocket Master Editor 1.0.3.exe" --shortcut-icon "$DESKTOP\Pocket Master Editor.lnk"'
  WriteRegStr HKCU "Software\Pocket Master Editor" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pocket Master Editor" "DisplayName" "Pocket Master Editor"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pocket Master Editor" "DisplayVersion" "1.0.3"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pocket Master Editor" "DisplayIcon" "$INSTDIR\Pocket Master Editor 1.0.3.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pocket Master Editor" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pocket Master Editor" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pocket Master Editor" "NoRepair" 1
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\Pocket Master Editor\Pocket Master Editor.lnk"
  RMDir "$SMPROGRAMS\Pocket Master Editor"
  Delete "$DESKTOP\Pocket Master Editor.lnk"
  Delete "$INSTDIR\Pocket Master Editor 1.0.3.exe"
  Delete "$INSTDIR\Pocket Master Editor 1.0.2.exe"
  Delete "$INSTDIR\Pocket Master Editor 1.0.1.exe"
  Delete "$INSTDIR\Pocket Master Editor.exe"
  Delete "$INSTDIR\Pocket-Master-Editor-Source.zip"
  Delete "$INSTDIR\GPL-3.0.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pocket Master Editor"
  DeleteRegKey HKCU "Software\Pocket Master Editor"
SectionEnd
