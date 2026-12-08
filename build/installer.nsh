!include "LogicLib.nsh"

; Preserve user preset-pack folder across NSIS uninstall / upgrade / reinstall
!macro customInit
  ${If} ${FileExists} "$INSTDIR\preset-pack\manifest.json"
    RMDir /r "$TEMP\neko-workbench-preset-pack-keep"
    CreateDirectory "$TEMP\neko-workbench-preset-pack-keep"
    CopyFiles /SILENT "$INSTDIR\preset-pack\*.*" "$TEMP\neko-workbench-preset-pack-keep"
  ${EndIf}
!macroend

!macro customUnInstall
  ${If} ${FileExists} "$INSTDIR\preset-pack\manifest.json"
    CreateDirectory "$APPDATA\neko-workbench\preset-pack-backup"
    CopyFiles /SILENT "$INSTDIR\preset-pack\*.*" "$APPDATA\neko-workbench\preset-pack-backup"
  ${EndIf}
!macroend

!macro customInstall
  ${If} ${FileExists} "$TEMP\neko-workbench-preset-pack-keep\manifest.json"
    CreateDirectory "$INSTDIR\preset-pack"
    CopyFiles /SILENT "$TEMP\neko-workbench-preset-pack-keep\*.*" "$INSTDIR\preset-pack"
    RMDir /r "$TEMP\neko-workbench-preset-pack-keep"
  ${EndIf}
!macroend
