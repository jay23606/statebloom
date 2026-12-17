---
'@statebloom/devtools': patch
---

The time-travel panel now returns focus to the element that had it before it opened, as the inspector already did. Escape closes the most recently opened inspector, signal graph or time-travel panel from anywhere on the page, not only while focus is inside it. The inspector's tab panel and the scrolling bodies of the signal graph, time-travel panel and render HUD can take keyboard focus, so a keyboard user can scroll them; the signal graph and time-travel bodies are named regions.
