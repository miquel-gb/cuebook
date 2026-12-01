; Cuebook installer additions (electron-builder includes this file in the NSIS script).
;
; Adds a "Shortcuts" page after the folder choice, with a checkbox for the desktop shortcut and
; one for the Start menu shortcut. electron-builder always creates both (with the right taskbar
; id); afterwards, customInstall removes the ones the user unticked. A silent install (/S) skips
; the page and keeps both.

!include nsDialogs.nsh
!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
  Var wantDesktopShortcut
  Var wantStartMenuShortcut
  Var desktopCheckbox
  Var startMenuCheckbox

!endif

; Inserted where the installer pages are declared, after the Modern UI is loaded (the page uses
; its header macro), so the page functions are defined here too.
!macro customPageAfterChangeDir
  Page custom shortcutsPageCreate shortcutsPageLeave

  Function shortcutsPageCreate
    !insertmacro MUI_HEADER_TEXT "Shortcuts" "Choose where you want to start Cuebook from."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ; Both are ticked the first time; going Back and forth keeps the user's choice.
    ${If} $wantDesktopShortcut == ""
      StrCpy $wantDesktopShortcut ${BST_CHECKED}
    ${EndIf}
    ${If} $wantStartMenuShortcut == ""
      StrCpy $wantStartMenuShortcut ${BST_CHECKED}
    ${EndIf}

    ${NSD_CreateCheckbox} 0 0 100% 12u "Create a &desktop shortcut"
    Pop $desktopCheckbox
    ${NSD_SetState} $desktopCheckbox $wantDesktopShortcut

    ${NSD_CreateCheckbox} 0 18u 100% 12u "Create a &Start menu shortcut"
    Pop $startMenuCheckbox
    ${NSD_SetState} $startMenuCheckbox $wantStartMenuShortcut

    ${NSD_CreateLabel} 0 44u 100% 24u "Session files (.cuebook) will open with Cuebook when you double-click them."
    Pop $0

    nsDialogs::Show
  FunctionEnd

  Function shortcutsPageLeave
    ${NSD_GetState} $desktopCheckbox $wantDesktopShortcut
    ${NSD_GetState} $startMenuCheckbox $wantStartMenuShortcut
  FunctionEnd
!macroend

!macro customInstall
  ${If} $wantDesktopShortcut == ${BST_UNCHECKED}
    WinShell::UninstShortcut "$newDesktopLink"
    Delete "$newDesktopLink"
  ${EndIf}
  ${If} $wantStartMenuShortcut == ${BST_UNCHECKED}
    WinShell::UninstShortcut "$newStartMenuLink"
    Delete "$newStartMenuLink"
    ; "Run Cuebook" on the last page used the Start menu shortcut; start the program directly.
    StrCpy $launchLink "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend

; electron-builder removes the "Cuebook session" file type but leaves the .cuebook extension
; pointing at it. Remove the extension too, unless something else has claimed it since.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    ReadRegStr $0 SHCTX "Software\Classes\.cuebook" ""
    ${If} $0 == "Cuebook session"
      DeleteRegKey SHCTX "Software\Classes\.cuebook"
      System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
    ${EndIf}
  ${EndIf}
!macroend
