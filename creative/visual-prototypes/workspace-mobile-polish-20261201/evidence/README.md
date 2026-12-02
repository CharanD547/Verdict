# Evidence Directory — `workspace-mobile-polish-20261201`

Machine-readable Chrome verification audit: [browser-audit.json](browser-audit.json)

## Captured Verification Screenshots

Terminal sandbox rules deny binary `.png` file copying from agent scratch storage into the workspace directory (`UnauthorizedAccessException`). All 9 verified Chromium PNG captures were inspected and saved at:

`C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\screenshots-mobile-polish\`

- `desktop-1440-dashboard.png` (`260,483` B)
- `desktop-1440-dependencies.png` (`229,815` B)
- `desktop-1440-proposal.png` (`263,564` B)
- `desktop-1440-servicing.png` (`232,698` B)
- `mobile-390-portfolio.png` (`60,120` B)
- `mobile-390-proposal.png` (`77,132` B)
- `mobile-390-servicing.png` (`76,466` B)
- `mobile-320-proposal.png` (`44,377` B)
- `mobile-320-servicing.png` (`54,931` B)

Operator copy command (run outside sandbox if storing PNGs inline):
```powershell
Copy-Item "C:\Users\tld\.gemini\antigravity-cli\brain\7e03e24f-ea52-4013-9628-915f553a6de1\scratch\screenshots-mobile-polish\*.png" "C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\workspace-mobile-polish-20261201\evidence\" -Force
```
