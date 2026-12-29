# Get Dwell consultation booking

A Calendly-style booking page for Get Dwell homeowners:

1. **Pick a date and time.** Open days and times come live from your Acuity calendar.
2. **Answer the request questions.** These are the same questions as the Jobber work request form: name, email, phone, address, kind of work, what you need done and how you heard about us.
3. **Book.** The server books the appointment in Acuity, which sends Acuity's confirmation email and syncs to your connected calendars. Then it opens a request in Jobber with the client, the property address and a note holding every answer.

```
booking/
  public/index.html   the consultation page (works on its own in preview mode with sample times)
  server.js           the server: Acuity times and booking, Jobber request, Jobber sign-in
  marketplace.js      marketplace Book online: right Acuity type per service and zip, Stripe card on file
  config/services.json        the master list: services, the 5 service areas and their zips, the Acuity type per area
  config/getdwell-acuity.json  what getdwell.com used before (kept for reference)
  test/run-tests.mjs  automatic checks against stand-in Acuity and Jobber servers
  test/marketplace-tests.mjs  marketplace checks against stand-in Acuity and Stripe servers
  .env.example        every setting the server reads
```

No npm packages are needed. It runs on Node 18 or newer.

## What lands where

| Step | Acuity | Jobber |
|---|---|---|
| Open days and times | `GET /availability/dates`, `GET /availability/times` for your consultation type | none |
| Customer books | `POST /appointments` (Acuity checks the time is still open) | Finds the client by email, or creates a new one with email, phone and billing address. Then it adds the property, creates the request ("Bathroom Remodeling consultation, Dec 21, 1:00 PM") and adds a note with all the answers and the Acuity booking number |
| Time was just taken | Refused | Nothing is sent. The customer is asked to pick another time |
| Jobber is down | The booking still goes through | The answers are saved to `DATA_DIR/jobber-failed.jsonl` so the office can enter them by hand |

## Set it up

### 1. Acuity
- API access needs Acuity's **Premium** plan (called Powerhouse on older plans).
- Go to **Integrations → API → View credentials** and copy the **User ID** and **API Key**.
- Open the consultation appointment type and note its ID. The ID is in the type's direct scheduling link, after `appointmentType=`.

### 2. Jobber app
- Sign in at https://developer.getjobber.com and create an app.
- Set the **OAuth Callback URL** to `https://YOUR-BOOKING-ADDRESS/jobber/callback`.
- Give it access to **clients** and **requests** (read and write).
- Copy the **Client ID** and **Client Secret**.

### 3. Run it on Render (or any Node host)
- Create a **New → Web Service** from `Samrosegithub/getdwell-app`.
  - **Branch:** `marketplace-mvp`
  - **Root directory:** leave it empty, so the marketplace page in `public/marketplace-mvp` is available too
  - **Start command:** `node booking/server.js`
- Add the settings from `.env.example` on the **Environment** tab.
- Add a small **persistent disk** mounted at `/var/data` and set `DATA_DIR=/var/data`. The Jobber sign-in renews every hour and must survive restarts.

### 4. Connect Jobber (once)
- Open `https://YOUR-BOOKING-ADDRESS/jobber/connect?key=YOUR_ADMIN_KEY` and approve access as a Jobber admin.
- To check it:
  - `/jobber/status?key=YOUR_ADMIN_KEY` shows the connected Jobber account.
  - `/jobber/check?key=YOUR_ADMIN_KEY` asks Jobber whether every field this server sends exists in your account's API version. Anything listed under `missing` needs a fix before going live.

### 5. Put it on the website
Point the **Schedule a consultation** button at `https://YOUR-BOOKING-ADDRESS/`, or embed it:

```html
<iframe src="https://YOUR-BOOKING-ADDRESS/" style="width:100%;min-height:900px;border:0" title="Book a consultation"></iframe>
```

You can pre-fill the kind of work with a link like `https://YOUR-BOOKING-ADDRESS/?service=Plumbing%20Repair`.

## Marketplace: Book online

The same server also runs the marketplace at `https://YOUR-BOOKING-ADDRESS/marketplace/`.

**What the customer does:** pick a service, enter a zip code, tap a day and a time, fill in one short form, add a card, and the visit is booked.

**What happens behind the scenes**
1. **Picking the right appointment type.** `config/services.json` is the master list, built from the Marketplace services sheet. It has the five service areas (Northshore, Chicagoland, Less than 20 min, 20-40 min, Greater than 40 min) with their zip codes, and the Acuity type each kind of visit uses. Handyman, Carpenter and Chore Tasker have one type per area; the rest use one type everywhere (Basement & Crawlspace Cleanup is Northshore only). The page and the server both read this file.
2. **Saving the card.** Stripe's secure card box shows on the page. Stripe saves the card to a Stripe customer through a SetupIntent. **Nothing is charged.** The card number never reaches this server.
3. **Booking in Acuity.** The appointment is booked as a normal client booking, not in admin mode and without turning emails off. So Acuity:
   - checks the time is still open
   - assigns a staff calendar the way it does for website bookings
   - sends the customer's confirmation
   - sends your **staff notifications**
   - syncs to every **connected calendar**, both your team's and the company's

   The answers go into the appointment type's own intake form. The address, project description and "how did you hear" fill the Standard Form, and Whole Home Assessment uses its own questions.
4. **Staff notes.** A note is added to the appointment, visible to staff only. It says where the card is ("Card on file in Stripe: Visa ending 4242 (customer cus_…). Charge it after the work is done.") and includes the address and any customer note.
5. **Jobber.** If Jobber is connected, the server finds the client by email or creates them, adds the property, and creates a request titled "Handyman visit booked online, Dec 22, 8:00 AM". The request's note holds the visit, the Acuity number, the card, every answer and the contact details. If Jobber fails, the booking still stands and the answers are saved to `DATA_DIR/jobber-failed.jsonl`. These are Jobber requests, not jobs. To create jobs with the visit on Jobber's schedule instead, first run `/jobber/check` and confirm the job fields it lists.
6. **Linking Stripe back to Acuity.** The Stripe customer gets the card as its default, the address, and the Acuity appointment number. Each saved card can book only one appointment.

**Charging after the job:** in Stripe, open the customer (search by email) and create a payment or invoice. The saved card is the default. Acuity will show the appointment as unpaid, because Acuity's API can't record a payment taken in Stripe.

**Descriptions.** Each appointment type's pricing blurb comes from Acuity. The server reads it from the Acuity API at startup (`GET /appointment-types`) and serves it, with name, price and minutes, at `/api/mkt/types`, so the page shows Acuity's current text under the price. `config/services.json` keeps a copy for the preview. A description changed in the services review is saved as the service's `desc` and overrides Acuity's text on the booking site only; Acuity itself is not changed.

**Services with no Acuity appointment type yet** (pressure washing, window washing, doors & windows, plumbing, air ducts, fences, roof drone video, attic assessment) go to the contact form on the live site (the same Jobber form as getdwell.com/contact). Areas with no type for a kind of visit (Handyman and Carpenter in Greater than 40 min, Chore Tasker in 20-40 min) say "can't be booked online in your area yet" with a button to the request form. The preview (no server) shows every path with sample times so the whole list can be reviewed, and has a "Present all services" tour.

To turn a service on: create its type in Acuity, then either add it to `config/services.json` and redeploy, or set `ACUITY_KIND_TYPES` on Render without a code change, for example `{"plumb": 12345, "handy": {"gt40": 67890}}`. Area keys: northshore, chicagoland, lt20, m20to40, gt40.

**Get estimate:** the request screen loads your own Jobber work request form (Jobber's embed), so those requests go straight into Jobber.

**Settings it needs:** `ACUITY_USER_ID`, `ACUITY_API_KEY`, `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY`. Without the Stripe keys, paid services ask customers to call instead of failing.

**Before going live**
- In Acuity, open **Notifications** and check that each team member's calendar has their email or phone under **Calendar notifications**. Then turn on **Booking updates**.
- Check that each team member's Google or Outlook calendar is connected in Acuity (**Sync with other calendars**).
- Make one real booking on a test service and check that:
  - the confirmation reaches the customer
  - the team member gets the notification
  - the event shows on their calendar and the company calendar
  - the staff note is on the appointment
  - the card shows under the Stripe customer

## Applying the services review

The services review page (one screen per service, used in meetings) saves each edit: name, book online or contact form, price, Chicagoland price, areas, Acuity type IDs (one per area, or one for all), a new type's name, description, what's included and not included, a Keep/Change/Drop verdict, notes, and follow-ups with an owner and due date.

It also helps run the meeting:
- **Filters** jump to the services that need a decision: no Acuity type (or a gap in one area), no zip codes, listed under two categories, or a price/hours mismatch. Back and Next then move only through that set.
- **Mismatch warnings** compare each Acuity type's description, price and length with what the review shows (for example a description that says $99 on a type that charges $129).
- **Listed twice:** a service under two categories shares its edits; the verdict, notes and follow-ups stay per listing.
- **getdwell.com today vs. after this review**, from the website's service list, including links to Acuity types that no longer exist.
- **Market prices** from public cost guides (Chicago where available), with the source linked.
- **Booking counts** from Acuity for the last 12 months, when they have been loaded (totals per appointment type only).
- **Present:** a second window (a TV) in present mode hides the edit fields and follows the laptop's window, in the same browser or on another device.

Nothing changes until someone asks for the edits to be applied. Then:

1. Export the review's saved edits (collection `edits`) to `edits.json`.
2. Run `node tools/apply-review.mjs edits.json --write`. It reads the sheet's current rows from `config/sheet-rows.json` (or `SHEET_ROWS`), updates `config/services.json`, rewrites `config/sheet-rows.json` as the sheet's columns A to I in review order, and prints a report. A service that shared a visit type with others and gets its own Acuity ID or new type becomes its own kind (`k_<id>`). A Drop verdict is reported, not applied.
3. Copy `config/sheet-rows.json` into the Marketplace services sheet (rows 2 to 56). Review notes, open follow-ups and what's included are added to the Notes column. What's included / not included also go into `config/services.json`, and the booking page shows them under the description (the visit's main service on the booking screen, each service on the contact screen).
4. Rebuild the marketplace page and the review page, run `npm test`, push, and Render redeploys the test server.

Applying never changes getdwell.com or Acuity. Acuity's prices are what customers are charged, so a price change in the review should also be made on the Acuity type.

## Preview mode
If the page can't reach the server, for example when opened straight from GitHub, it shows sample times and a "Preview mode" note, and nothing is booked or sent. If the server runs without Acuity settings, the page still shows sample times, but bookings create Jobber requests. That way you can test Jobber first.

## Test
```
npm test
```
This runs the real server against stand-in Acuity and Jobber servers. It covers:
- reading open days and times, and booking
- creating the Jobber client, property, request and note
- matching returning customers by email
- the hourly Jobber sign-in refresh
- a time taken in the meantime
- Jobber errors and spam
- the admin pages and rate limits
- the marketplace: the right Acuity type for each of the 5 areas, refusals, descriptions from Acuity
- applying review edits to the master list and the sheet rows

## Good to know
- The Acuity appointment holds the time on your calendar. The Jobber request does not schedule a Jobber assessment yet. That can be added once `/jobber/check` confirms the assessment fields for your Jobber API version.
- A returning customer gets the new address added as another property, even if it's the same house.
- To also copy answers into Acuity intake-form questions, set `ACUITY_FIELD_MAP`. See `.env.example`.
- Keys are only read from environment settings and never reach the browser.


## Scheduling tool: manual booking (office only)

`/admin/schedule?key=YOUR_ADMIN_KEY` books a specific person directly, without Acuity's automatic assignment.
The key leaves the address bar as soon as the page opens and is kept only for that browser tab.

- **Book someone**: pick the person, the visit, a day and an open time, then the client. With the office override,
  a time that isn't open can be booked on that person's calendar (Acuity books it as the office: `admin=true`).
  The job address, notes and who booked it go into the Acuity appointment notes.
- **All appointment types**: every active Acuity type, sorted by use, with its ID and a link to its booking page:
  - *Manual booking*: books one person directly (Acuity categories "By Trade Partner" / "By Equipment Needed",
    ScheduleV-style tools, estimator codes) and is not on getdwell.com.
  - *Customers book it*: used by getdwell.com or the new booking site.
  - *Not used anywhere*: candidates to remove from Acuity after the services review. Nothing is deleted here.
- The database is `config/manual-booking.json` (built from Acuity's type list, read 2026-12-28). With
  `ACUITY_USER_ID` and `ACUITY_API_KEY` set, the page reads Acuity live: each type's calendars (a type with one
  calendar books one person), calendar names, open days and times, and any types made since.

- **Staff types and calendars**: every staff type with the calendars it books, *by person* (each person's own
  types, the ones only they are connected to, first; then the shared ones) or *by type*. **Edit** changes which
  calendars a type books in our list only (`DATA_DIR/manual-calendars.json`); Acuity is not changed. **Changes**
  lists every edit next to what Acuity has, to copy or download for the move to our own scheduling platform.
  Booking someone Acuity doesn't have on that type yet shows a warning (use the office override).

- **Go through the list**: one appointment type at a time (everything, or just staff, customer, unused types),
  with its calendars and booking page; mark it **Keep**, **Don't keep** or **Not sure**, add a note, and it moves on
  (keys: ← → K D S). "Only ones not marked yet" skips what's done; **What we marked** lists the three groups to
  copy or download. Saved in `DATA_DIR/manual-marks.json`; nothing changes in Acuity. The marks also show as tags
  and filters in the other tabs.

`/admin/acuity-types?key=YOUR_ADMIN_KEY` (or `.json`) lists every Acuity type straight from the API, private ones
included, with IDs and booking-page links, for looking up an ID during the review.

## Matching Acuity types (2026-12-28)

All 118 active Acuity types now have their IDs (read one by one from Acuity's direct-link picker, checked against
the name shown; the 3 inactive grab bar types have none). Linked in the master list: Roof Drone Video & Assessment
(34596234), Attic Assessment (one type per area; none over 40 min), Handyman over 40 min (TF 64462217) and both
fence services (13507991). The review page suggests the other matches first and never suggests staff tools.
Zip codes not on any area list follow the Greater than 40 min rules (company policy on getdwell.com). If only one
area of a service books online, the whole service uses the contact form.


## New appointment types from the review

Acuity's API can't create appointment types, so the review page drafts them and hands them over:
**+ New appointment type** (in a service's Acuity section) takes the name, price, length, description, areas,
calendars, Acuity category and private setting, and saves a draft with the review's edits. **Create it in Acuity**
opens Acuity's Appointment Types panel with every detail ready to copy; paste the new type's ID back (Scheduling
Page → Link → Direct Link shows it) and **Link it** fills it in for those areas like any picked type. Until then the
draft doesn't book: the apply tool keeps it in `draftTypes` in the master list and writes "To create in Acuity: …"
into the sheet notes.
