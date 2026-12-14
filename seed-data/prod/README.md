# Prod seed events

Imported with Actions > Seed import (`docs/runbooks/production-launch.md` C2). Every row has a
`host_page`, so the importer creates the page owned by the Techhub account and shows
"Added by Techhub" until the page is handed over (`docs/runbooks/seed-handover.md`).

## launch-2026-12-14.csv

15 events, 13 pages. Built from the organiser intake sheet of 2026-12-14 plus
`seed-data/dev/real-events.csv` for fields the sheet lacks (Eminence 5.0, SpiritX 2.0's date and
venue, PearlHack 4.0's venue, Data Odyssey's description).

Corrections to the sheet:

- Some date cells were typed as DD/MM but Excel read them as MM/DD (cell format `mm-dd-yy`).
  Swapped back: Eminence 6.0 → 3 Oct 2026, NeuroX 1.0 → 1 Jul 2026, Hactivate → 10 Jan 2025,
  UoK Robot Games 2k26 → 9 Oct 2026, The Launchpad 1.0 → 8 Dec 2026. NeuroX and Hactivate match
  the dates researched earlier for `real-events.csv`.
- Date-only rows use 09:00 to 18:00 Sri Lanka time.
- Tracking parameters (`utm_source`, `mibextid`) removed from links; tags cut to the first 5.
- hackX 11.0: listed at its grand finale venue (Waters Edge, Battaramulla) on 11 Nov 2026.
- Contact names, emails and phone numbers stay out of the CSV.

Not imported (missing data, never invented): no dates for Medusa, NetX IoT Challenge,
DEVTRACK 2.1, PLYMHACK; no venue for Dev{thon} 3.0, MoraXtreme 11.0, CipherHunt'26.
