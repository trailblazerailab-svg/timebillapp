# TimeBill user guide

TimeBill tracks the time you spend for clients, shows you what you have earned, and turns unbilled time into invoices. Everything is stored on your own computer. Use the four tabs at the top: Timer, Manual entry, Entries and Report. A Download backup link sits at the bottom of every screen. The app follows your system's light or dark setting.

## Tracking time with the timer

1. Open the Timer tab.
2. Fill in Client, Project and Task (see "Choosing or typing names" below).
3. Leave Billable on if you charge for this task, and enter your hourly rate. Turn it off for unpaid work; the rate field disappears.
4. Set Total time (the time you intend to spend), or leave it at "No limit" to count up like a stopwatch.
5. Press Start timer. The start time is recorded.
6. Press Pause timer when you step away, and Resume timer to carry on. Paused time is not counted.
7. Press Stop and save when you finish. The entry is saved with the stop time and a message shows the time recorded.

When the total time is reached the timer says "Time is up" but keeps running until you stop it. If you started a timer by mistake, press Discard and confirm; nothing is saved.

A running timer keeps going if you reload the page, close the tab or restart the server, and shows the right time when you come back. Only one timer can run at a time.

## Pomodoro

Turn on Pomodoro before you start. Set Total time, the Work length and the Break length in minutes. The bar shows how the total will be split into work and break blocks, with the last block shortened if it does not fit. The ring shows which block you are in and how long is left in it.

Break time is not billed or counted as hours: when you stop, the breaks that have started are saved with the entry and subtracted from its duration. Pausing freezes the Pomodoro clock.

## Manual entry

Use Manual entry when you did not use the timer. Fill in the same Client, Project, Task and Billable fields, then the date, start time and end time. The duration and billable amount update as you type. End must be after start. Press Save entry. There is no break field; the duration is simply end minus start.

Two entries cannot cover the same time. If your times overlap another entry, nothing is saved and a message under the time fields names the entry that clashes (its client, project, task, times and date; the times in the message are UTC). Change the date, start or end so the entry sits before or after that one, or edit or delete the other entry first. Entries that only touch, one ending when the next starts, are fine. Billed entries count too. The timer is the exception: Stop and save always keeps what you tracked, even if it overlaps something.

## Choosing or typing names

Client, Project and Task are combo boxes. Click the arrow to see your saved names, or start typing to narrow the list. While you type, the list shows only when something matches. Press Tab or Enter, press Escape, or click elsewhere to close it.

- Pick a name from the list, or type a new one. A new name shows "New client (or project, task). It will be saved to your list." under the field, with no popup, and appears in the lists from then on.
- Lists are narrowed. Projects show only the chosen client's projects, and tasks only the chosen project's tasks. A new client or project has an empty list below it, so type the next name.
- Names ignore capitalisation: typing "northwind studio" uses the saved "Northwind Studio".
- Picking an existing task fills in its saved rate and billable setting. If you type a different rate, the task's rate is updated for future time.

## Billable work and rates

The hourly rate belongs to the task, not to each entry. Changing the rate affects amounts shown for unbilled time. Once time has been invoiced, the rate used on the invoice is kept, so later rate changes never alter past invoices or billed amounts.

A billable task needs a rate. Once any time on a task has been invoiced, you cannot switch that task between billable and non-billable. Non-billable time counts in hours but never in revenue, and it is never invoiced.

## Entries: edit and delete

The Entries tab lists entries newest first, with duration and amount. The Show menu sets how far back to look: Last 30 days, Last 60 days (the default), Last 6 months or All time. Long lists show 100 at a time; press Load more for the next 100. Use Edit to change the names, billable setting, rate, date or times, and Delete (after confirming) to remove an entry. If an edit would overlap another entry you see the same overlap message as on the Manual tab, and the entry is unchanged.

Billed entries show a Billed badge and are read-only: they cannot be edited or deleted.

## Report dashboard

Open the Report tab.

- Weekly or Monthly switches the period. Weeks run Monday to Sunday. The arrows move to the previous or next period. Paging months keeps the same day of the month, so switching to Weekly afterwards shows the week containing that day (back in the current month it is today's week). Times are grouped by your local time zone, and an entry belongs to the period in which it started.
- Four cards show Hours, Revenue, Billed and Unbilled for the period and filters.
- Below, each client shows its hours and revenue, with its projects listed underneath. Turn on Show task detail to see tasks under each project; non-billable tasks are marked and show no revenue.
- Filters (a side panel on wide screens, a sheet behind the Filters button on a phone) work like a pivot table. Tick or clear a client to select or clear all its projects; a client with only some projects ticked shows a partly ticked box. Select all and Clear are shortcuts.
- The status filter All, Billed or Unbilled changes the totals and rows to match.

## Generating an invoice

On the report, a client with unbilled billable time has a Generate invoice button. A client with nothing left to bill shows "All billed" (or "Nothing to bill" if there is only non-billable time).

1. Press Generate invoice. A preview lists the entries, their rates and the total.
2. Check it and press Create invoice. Press Cancel to leave everything unchanged.
3. The entries become billed, an invoice number such as INV-0001 is assigned, and a link opens the invoice.

The invoice covers only that client's unbilled billable entries inside the period and project filters you are looking at. Unbilled time outside that period stays unbilled until a later invoice. Pressing the button twice cannot bill the same time twice. All invoices are listed on the Invoices page, reached from the Report tab. Time on a task without a rate cannot be invoiced.

## Printing and saving as PDF

Print is on the Report tab and on each invoice page. It opens your browser's print dialog, and the page prints without menus, filters or buttons. To make a PDF, choose "Save as PDF" (or "Microsoft Print to PDF") as the printer, then Save. The printed report shows the period, status and project filter used.

## Backup

Your data is one database file on the computer that runs TimeBill (`server/data/timebill.db` when started with npm). To download a backup, press Download backup at the bottom of any screen. Your browser saves `timebill-backup-<date>.db`. Keep copies somewhere safe. To restore, stop the app and replace the database file with the backup; there is no restore button.

## Installing the app

When TimeBill is run with `npm start` (the built app), your browser can install it like an app, with its own window and icon. In Edge or Chrome, use the install icon at the right of the address bar, or the browser menu (Apps, Install this site as an app). On a phone, use the browser's Add to Home screen. Installing needs a secure address: http://localhost works, but another computer's plain http address usually does not offer installation. It is not available in the development server (`npm run dev`).

An installed or open TimeBill still needs the server running on your computer. If the server cannot be reached, the app screen still opens, or an "offline" page appears, but nothing can be loaded or saved until the server is back. Your data is never cached in the browser.

## Dark mode

TimeBill switches between its light and dark colours to match your system setting (Windows or macOS appearance, or the phone's). There is no switch inside the app. Printing and Save as PDF always use the light colours.
