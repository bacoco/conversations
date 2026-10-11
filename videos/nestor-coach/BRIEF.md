---
workflow: general-video
flow: automation
storyboard: no
message: "Le coach Nestor : ce qu'il fait avant, pendant et après une demande"
angle: show-it — the coach's six moments, each rebuilt as the panel shows it
destination: in-app home video, right panel of L'Assistant (object-fit contain)
aspect: "9:16"
language: fr + en (variable `lang`, one render per language)
length: 74s
audio: silent (autoplays muted in the browser)
---

## Intent
Loic (2026-10-11): "une vidéo m'expliquant comment on l'utilise… uniquement sur le coach".
Six moments, in the order of use: nothing written (Nestor writes the request with you),
while you write (one line above the field: a close request, then a tip), read my request
(what works, a question, the ready request), after the answer (does it suit you, a
targeted correction), before sending it to someone (the facts check and the workshop),
the Assistant did not understand (redo the request with Nestor); then the one setting.

## Notes
- No live capture: the panel screens are rebuilt in HTML from the real Nestor
  illustrations and the app's FR/EN strings.
- Font: Marianne (DSFR). Same look as `videos/robin-intro`.
- Render: `npx hyperframes@0.8.144 render . -o renders/nestor-coach-fr.mp4 --variables '{"lang":"fr"}'`
