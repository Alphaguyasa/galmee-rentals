# ROADMAP: Galmee Rentals

Build order: M-next first, then M-after, then the remaining open items below.

## M-polish: everyday details

- [x] "For rent" post for an empty unit: text in Amharic, Afaan Oromo or English and a picture (with or without a photo), shared from the owner's own phone; the draft is remembered on the phone; offered as soon as a rental ends
- [x] Reports, month totals and broker matches read every row, also past 1,000
- [x] Lease start and end days are picked in the Ethiopian calendar (day, month, year) instead of a Gregorian date box; an end before the lease start is flagged
- [x] Share what a renter still owes from the phone's share menu (Telegram, WhatsApp, SMS, or copy), with the last payments

## M-next: Tier 1 close-out

- [x] Daily schedule that makes the bills of a new Ethiopian month (every night at 00:05)
- [x] Rent receipt layout + print/Telegram (58/80 mm print and reprint, numbered RENT-000001 per landlord; the same receipt as a text for Telegram or SMS)
- [x] Reminder SMS rows: 3-days-before + due-date generator ("Send rent reminders now" on the rent screen; the daily run joins the billing schedule)

## M-after: Tier 2 and 3

- [x] Collected vs outstanding report per property + CSV (owner and manager, any Ethiopian month)
- [x] Offline queue for `rn_record_payment`
- [x] Broker: restrict listing edits to owner/manager + matches screen polish (matches ordered by area asked then closest under budget, with area, bedrooms, how far under budget and a call button for the owner)
- [x] Owner statement per property (print/PDF)
- [x] Deposits ledger on lease: received, given back, kept with a reason, wrong rows cancelled; a paper to sign, all deposits held with renters who left first, and the full export
- [x] Staff invite + role gates

## Scope limits

- No tenant-facing portal: SMS is the tenant interface.
- Listings carry at most one photo for now.
- The demo data loader is complete; no further work on it.

## M0: Foundation (shared pattern for all Galmee products)

- [x] Next.js App Router + TS + Tailwind + shadcn/ui scaffold; `npm run build` passes
- [x] PWA manifest, icons, offline shell; installs from Android Chrome
- [x] Supabase client (`@supabase/ssr`) with `.env.example` values; middleware session refresh
- [x] Auth: sign up, log in, log out; after first signup call `create_tenant` (vertical `rentals`)
- [x] next-intl with `am`, `om`, `en`; language switcher; Ethiopic-friendly font (Noto Sans Ethiopic)
- [x] Ethiopian calendar date display helper + tests
- [x] App shell: bottom navigation on mobile, sidebar on desktop, tenant name and logo
- [x] Staff management (owner only): invite staff, set role
- [x] Generated Supabase TypeScript types committed

## M1: Core screens

- [x] Customers: search by name/phone from the door board, detail with balance on the tenant page
- [x] Items and stock: not used by this product (rentals have no stock)
- [x] Payments and credit: record payment, credit statement
- [x] Reports: today / this week / this Ethiopian month (or any days): rent collected, rent bills due, who owes now; export CSV (owners and managers, Rent → Reports)
- [x] Offline queue for the main money action with sync status indicator

## M2: Galmee Rentals features

- [x] Property and unit list (vacant/occupied)
- [x] Tenant profile
- [x] Rent schedule
- [x] Payment entry
- [x] Overdue list
- [x] Broker mode: listings and client matching
- [x] Seeker auto-match: client requests matched to the landlord's own vacant doors; matching seekers get an SMS row when a rental ends, once per door
- [x] Migration: rn_properties
- [x] Migration: rn_units
- [x] Migration: rn_leases
- [x] Migration: rn_rent_invoices
- [x] Migration: rn_listings
- [x] Auto-generate rent invoices at the start of each Ethiopian month (nightly schedule; the "Bill this month" button stays)
- [x] Overdue calculation

## M3: Notifications

- [ ] SMS/Telegram rent reminder 3 days before due and on the due date
- [ ] Edge Function reads `notifications` queue and sends (needs AfroMessage/Telegram keys: ask in the decision log)

## M4: Demo ready

- [ ] Demo tenant "Galmee Rentals Demo" with data (one-tap loader is in the app; the demo account itself must be created first): 4 properties, 30 units, 25 leases, 3 months of rent history
- [ ] Demo login documented in the decision log for Alpha (password set by Alpha, never committed)
- [x] The main action works in airplane mode: the screen opens cold from its kept copy, a rent payment waits on the phone and is recorded once when the internet is back (checked in a real browser at phone size with the network cut)
- [ ] Amharic and Afaan Oromo text reviewed list in the decision log for Alpha (native speaker)

## M5: Client ready

- [x] Receipt printing (58/80 mm thermal), and the receipt as an SMS or in Telegram from the phone
- [x] Data import from Excel/CSV: the rent book, one row per door with its renter, paid-until day (Ethiopian or Gregorian), due day and deposit; every row checked before saving, nothing added twice
- [x] Export all tenant data to Excel
- [x] Error monitoring hook (Sentry, DSN via env)
- [x] README: setup, env vars, deploy steps

## Q: Quality and security baseline (do these inside M0 and M1, not after)

- [x] `docs/DESIGN.md` written per the frontend guidelines (palette, type with Ethiopic support, layout wireframes, reviewed against generic defaults)
- [x] Tailwind theme tokens and `next/font` fonts from DESIGN.md
- [x] `server-only` Data Access Layer in `src/server/dal/`; every Server Action validates with zod and re-checks auth + role
- [x] Security headers and CSP with nonce (the security guidelines section 5)
- [x] Cross-tenant RLS test extended to this product's tables and passing
- [x] Playwright screenshot script for 360 px and 1280 px
- [x] `npm audit` clean, Dependabot active
- [x] Self-audit (the security guidelines section 9) recorded in the dev log
- [x] Public "Your data and Galmee" page (`/trust`, am/om/en): whose data it is, who sees it, payments that cannot be edited, rent payments without network, leaving with your data, how to report a problem; each sentence is shown only when the feature behind it has shipped here (claims checklist checked by tests). `/.well-known/security.txt`; link on the login and sign-up pages
- [x] Screen theme: Light, Dark or follow the phone (at the end of home on a phone, in the side bar on wide screens); kept per browser and painted by the server, so there is no flash; dark colours pass WCAG AA (contrast test, and axe in both themes in the screenshots script)
- [x] The phone's address bar follows the chosen screen theme (the header colour in light and in dark, both with media queries when following the phone)

## M-money: money at the desk

- [x] Rent reminder SMS every night, switched on in Setup (queued; they leave once the SMS sender has its key)
- [x] Cash of the day: rent taken in by method and by person, with signature lines on paper; staff see only their own
- [x] Subscription page for owner and manager, and a note under the header when a payment is due. Payment steps show once `GALMEE_PAY_TO` is set

## M-desk: fixing mistakes and rents that change

- [x] Correct a renter's name or phone, a property's name and address, a door's name, type and asking rent; take a door off the list when nobody rents it
- [x] Every door and every late renter is read, also past 500; a phone is found whether it was typed with 0 or +251
- [x] Read-only when the subscription is not paid: rent waits on the phone instead of being lost, and the form says why
- [x] Forms keep what was typed when something is refused or the connection drops; a missing record keeps the navigation
- [x] A new rent from a chosen month, with the history of rents
- [x] Water, electricity and other bills on a renter, beside the rent
- [x] Take back a wrong payment, with the reason
- [x] What each property costs (repairs, taxes, wages): written down per property or door, what is left of the month's income, taken off on the owner statement, and in the Excel file with everything
- [x] Empty doors with how long each has been empty and the rent not earned, the longest first
- [x] One bill for a whole building (one water or electricity meter, a guard): split equally or by the people behind each door, with the owner's own part, to the cent; sent twice it bills nobody twice
- [x] A renter's statement for one Ethiopian year: every bill and payment with the balance after it, to print or save as PDF

## M-offline: a phone that opens anywhere, and a phone that is shared

- [x] Every screen a person opened by tapping also opens without a network, with its scripts, and so do the leases that are behind with the rent, even if nobody opened them; until now only a screen loaded whole was kept, so a tapped one could answer "no internet" during a power cut
- [x] Log out removes the kept screens from the phone, also those of anyone who was logged in there before, and waits until everything recorded without a network is sent, so it never goes out under the next person's name
- [x] A broken connection never throws away what was typed in a form: the text stays, and the screen says whether it was sent or may already be saved

## M-papers: telling renters, and papers to sign

- [x] Messages to send today: late rent and rent due in the next 3 days, and people looking for a place like an empty door, each opened in the SMS app of the landlord's phone with the number and the words filled in; the list remembers which were opened
- [x] Taking rent: what is late, all that is owed, or one to three months ahead in one tap, and the change to give back for cash
- [x] A rental contract to sign, filled from the rental: what is not agreed on is unticked and left off the paper, with room for own lines and two witnesses
- [x] A letter about late rent with every open bill, the sum and until when it is to be paid
- [x] A sheet for the state of the rooms, filled in and signed on moving in and on leaving, with keys and meter readings

## M-year: the year on one page

- [x] The rent year: every door against the twelve months with paid, part paid, late and not due yet, what came in and what is owed, printed sideways or as an Excel file
- [x] Money received for the accountant as an Excel file, for a month or for a tax year (Hamle to Sene): by property and month, by day and way of paying, and every payment with its door and renter; cancelled payments taken off

## M-drawer: money that leaves the drawer without a sale

- [x] Expenses, what the owner took, what went to the bank and change put in are written down when they happen; a wrong one is struck out with a reason; expenses of the month by kind for owner and manager
- [x] The cash of the day takes them off in one figure and says how it was worked out, per person too, also on the printed closing sheet; everybody who only sees their own money sees their own moves
- [x] In the Excel export

## M-many: a whole building at once, and putting right what was typed wrong

- [x] Several doors in one go ("Room 1-12, Shop 3"), with what will be added shown before it is saved
- [x] A new rent for all renters of a building from one month on: so much percent or birr more, rounded, each still to be changed by hand; the renters get a message with the old and the new rent
- [x] Water and electricity from the meter of each door: the last reading is there, the new one is typed, and each renter is billed for what was used; the readings stand on the bill and the statement
- [x] The collection round on paper: late rent and rent due in the next days, door by door, with room for what was received and a signature
- [x] A broker's listing or client can be corrected, and opened again when a deal falls through
- [x] Receipt, contract, letter, sheet for the rooms, deposit slip, statement and messages in the renter's language, whatever the screen is in; the phone remembers the choice

## M-repairs: what is broken

- [ ] What is broken is written down for a door or a building with a number, given to somebody, repaired (what it cost goes into the costs) or closed with a reason; the renter gets a message that it is done; each door shows its repairs and what they cost. The screens are ready and appear once the change is in the database
- [ ] A renter reports a problem by Telegram, with photos

## M-contracts: what was agreed, and until when

- [x] A proforma for an office: the rent of an empty door, or some months ahead for a renter
- [ ] Until when a contract is: on the renter, on the contract paper, and two months before the end on the first page with a message to the renter. The screens are ready and appear once the change is in the database
