!include nsDialogs.nsh

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Sakhi"
  !define MUI_WELCOMEPAGE_TEXT "Sakhi puts voice commands, screen reading, and dictation right on your desktop.$\r$\n$\r$\nSelect Next to explore what you can do with Sakhi and choose where to install it."
  !insertmacro MUI_PAGE_WELCOME
  Page custom SakhiFeaturesPage

  Function SakhiFeaturesPage
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "Meet Sakhi" "What the Island can do for you"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 3u 100% 12u "Talk and take action"
    Pop $0
    ${NSD_CreateLabel} 0 18u 100% 24u 'Say "Hey Sakhi" to ask a question or open an app.'
    Pop $0
    ${NSD_CreateLabel} 0 46u 100% 12u "Read your screen"
    Pop $0
    ${NSD_CreateLabel} 0 61u 100% 24u "Read visible text locally or ask a vision model about an image."
    Pop $0
    ${NSD_CreateLabel} 0 89u 100% 12u "Capture your ideas"
    Pop $0
    ${NSD_CreateLabel} 0 104u 100% 27u "Dictate with Wispr Flow, organize copied items, and record your screen."
    Pop $0
    nsDialogs::Show
  FunctionEnd
!macroend

!macro customFinishPage
  Function OpenSakhiFromSetup
    ${If} ${isUpdated}
      StrCpy $1 "--updated"
    ${Else}
      StrCpy $1 ""
    ${EndIf}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd
  !define MUI_FINISHPAGE_TITLE "You're all set"
  !define MUI_FINISHPAGE_TEXT "Open Sakhi to show the Island on your desktop. You can enable Start with Windows in Sakhi Settings if you want it to open at sign-in."
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "Open Sakhi"
  !define MUI_FINISHPAGE_RUN_FUNCTION "OpenSakhiFromSetup"
  !insertmacro MUI_PAGE_FINISH
!macroend
