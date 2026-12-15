# Get Dwell marketplace MVP (preview)

A search-first booking page for Get Dwell homeowners: search or browse
Repair / Improve / Maintain, pick a pro and a day (flexible lowest price or a
certain day), enter contact details, review and book. It is a front-end
preview only — nothing is sent or saved.

- Open `index.html` in a browser (it loads Vue 3 from unpkg and the logo and
  category art from getdwell.com).
- `?when=list` switches step 2 to the list layout; the default is date tiles.
- Prices, ratings and availability are sample data inside the page script.

`tools/port-from-canvas.py` converts the Claude design-canvas source
(`MVP-Tiles.dc.html`) into this standalone page:

    python3 tools/port-from-canvas.py MVP-Tiles.dc.html public/marketplace-mvp
