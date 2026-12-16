# Get Dwell consultation booking

A Calendly-style booking page for Get Dwell homeowners:

1. **Pick a date and time.** Open days and times come live from your Acuity calendar.
2. **Answer the request questions.** These are the same questions as the Jobber work request form: name, email, phone, address, kind of work, what you need done and how you heard about us.
3. **Book.** The server books the appointment in Acuity, which sends Acuity's confirmation email and syncs to your connected calendars. Then it opens a request in Jobber with the client, the property address and a note holding every answer.

```
booking/
  public/index.html   the page (works on its own in preview mode with sample times)
  server.js           the server: Acuity times and booking, Jobber request, Jobber sign-in
  test/run-tests.mjs  automatic checks against stand-in Acuity and Jobber servers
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
  - **Root directory:** `booking`
  - **Start command:** `node server.js`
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

## Good to know
- The Acuity appointment holds the time on your calendar. The Jobber request does not schedule a Jobber assessment yet. That can be added once `/jobber/check` confirms the assessment fields for your Jobber API version.
- A returning customer gets the new address added as another property, even if it's the same house.
- To also copy answers into Acuity intake-form questions, set `ACUITY_FIELD_MAP`. See `.env.example`.
- Keys are only read from environment settings and never reach the browser.
