# TimeBill user guide

TimeBill tracks the time you spend for clients, shows you what you have earned, and turns unbilled time into invoices. Everything is stored on your own computer. Use the four tabs at the top: Timer, Manual entry, Entries and Report.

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

## Choosing or typing names

Client, Project and Task are combo boxes. Click the arrow to see your saved names, or start typing to narrow the list.

- Pick a name from the list, or type a new one. A new name shows "New client (or project, task). It will be saved to your list." and appears in the lists from then on.
- Lists are narrowed. Projects show only the chosen client's projects, and tasks only the chosen project's tasks. A new client or project has an empty list below it, so type the next name.
- Names ignore capitalisation: typing "northwind studio" uses the saved "Northwind Studio".
- Picking an existing task fills in its saved rate and billable setting. If you type a different rate, the task's rate is updated for future time.

## Billable work and rates

The hourly rate belongs to the task, not to each entry. Changing the rate affects amounts shown for unbilled time. Once time has been invoiced, the rate used on the invoice is kept, so later rate changes never alter past invoices or billed amounts.

A billable task needs a rate. Once any time on a task has been invoiced, you cannot switch that task between billable and non-billable. Non-billable time counts in hours but never in revenue, and it is never invoiced.

## Entries: edit and delete

The Entries tab lists your last 60 days, newest first, with duration and amount. Use Edit to change the names, billable setting, rate, date or times, and Delete (after confirming) to remove an entry.

Billed entries show a Billed badge and are read-only: they cannot be edited or deleted.

## Report dashboard

Open the Report tab.

- Weekly or Monthly switches the period. Weeks run Monday to Sunday. The arrows move to the previous or next period. Times are grouped by your local time zone, and an entry belongs to the period in which it started.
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

Your data is one database file on the computer that runs TimeBill (`server/data/timebill.db` when started with npm). To download a backup, open `/api/export/db` on the app's address, for example `http://localhost:5173/api/export/db`. Your browser saves `timebill-backup-<date>.db`. Keep copies somewhere safe. To restore, stop the app and replace the database file with the backup.
