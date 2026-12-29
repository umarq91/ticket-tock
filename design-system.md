# Ticket-Tock · Night Board

Updated 29 December 2026 · Web reference and mobile implementation guide

A visitor should be able to scan for a show, compare the total cost and understand how the ticket will arrive before paying. The visual reference is a concert hall schedule under lime stage lights.

## Foundation

Use the tokens and component classes in `app/globals.css`. Fonts are self-hosted by `app/layout.tsx` with licenses in `assets/fonts`.

| Token | Value | Role |
| --- | --- | --- |
| `--background` | #08090b | Continuous page background |
| `--surface` | #141517 | Field, menu, ticket detail |
| `--line` | #333438 | Hairline between listings or sections |
| `--foreground` | #ffffff | Event name, total, form label |
| `--muted` | #b9bbbf | Venue, explanatory text |
| `--lime` | #c7ff1a | Showtime, active underline, focus, primary action with black text |
| `--warning` | #ffbf61 | Action needed or pending review |
| `--danger` | #ff9292 | Destructive action, problem or dispute |

- Set event names and short headings in uppercase Anton with `tt-display`. Use 44–112px for the market masthead, 36–64px for page titles and 24–40px for events. Keep the real case of names in the data.
- Use Inter for the wordmark, navigation, prices, paragraphs and controls. Use 16px for input text, 14–16px for supporting information and at least 12px for metadata.
- Use `tt-mono` (Geist Mono) for showtimes and numeric identifiers. Use tabular numerals for aligned money. Always preserve meaningful cents and show the currency.
- Start from a 4px spacing unit. Align navigation, masthead and listings to a 1280px container with 16, 24 and 32px gutters at mobile, small and large breakpoints. Keep reading and form columns narrower. Use 6px corners on controls and 1px dividers. Avoid repeated floating panels and decorative glows.

## Surfaces

**Discovery.** Keep search and selling in reach. Use the crowd photograph once across the masthead with live text on its dark side. Display the selected city or market and actual date range. Use a single scrollable date rail. Include a way to reset filters and reach a specific date. Show an honest empty, filtered or prelaunch state when inventory is unavailable. Never invent listings or urgency.

**Schedule.** Each listing is a single ticket-shaped action with a dashed price stub and semicircular cutouts. At 736px and below the stub moves under the event. Decorative artwork comes from a four-print WebP atlas keyed by normalized event title and start time. Reuse EventPrint across the schedule, receipt, orders and seller views. These prints are independent of seller evidence. Align local date and lime time, event and venue, section, fee-inclusive price and arrow. On phones place the section below the venue and allow long names to wrap. Use a public event cover when available. Never use ticket screenshots as artwork. Avoid placeholder imagery.

**Ticket detail.** Link each listing to a public event page with a share action and selectable offers. Keep the selected offer in the URL across sign-in. On mobile give the receipt the full width and keep the next action reachable. Show transfer method, ticket price, service charge and total. Retain sign-in, own-listing protection and the explicit date check before checkout.

**Selling and orders.** Group form fields by task with visible labels. Keep price and proceeds distinct. Show the next transfer action, proof state, deadlines and problem reporting alongside each order. Manual evidence review cannot establish issuer authenticity. Keep private evidence out of the public feed.

**Account, support and operations.** Use short display headings, aligned text, sections separated by rules, and compact menus. Keep dense admin tables horizontally scrollable inside their own region. Status must have a text label. Preserve destructive actions in red and pending actions in amber.

## Notifications

**To do and news.** A thing to do stays under To do until the work itself is finished. Opening, reading, dismissing or "Mark all read" never removes it. When it is finished it moves to history with a quiet Done chip. News is only read or unread. Never offer a way to hide something that still needs action.

**Bell.** Show it to signed-in people at every width, next to the account menu. The badge adds open things to do and unread news, up to 99+. It is amber while anything is left to do and lime otherwise. Opening the panel marks nothing as read. The panel lists up to five things to do, nearest deadline first, then recent news. It is 400px wide from the bell and full width under the header on phones.

**Row.** The whole row is one link. Show the icon, title, body, time and state. On the page at 640px and above, align time, icon, text and action in columns like the schedule. Unread has a lime dot on the icon, a bold title and a spoken label. A deadline chip is amber, and red with less than three hours left or when overdue. Let long event names wrap.

| Tone | Color | Use |
| --- | --- | --- |
| `action`, `warning` | `--warning` | Something to do, a payment on hold |
| `success` | `--lime` | Approved, received, paid |
| `info` | `--foreground` | Progress that needs nothing |
| `danger` | `--danger` | Rejected, cancelled, lost |

**Toast.** Show it only for something that arrives while the person is on the site, never on first load, with the panel open or on the notifications page. Keep it at the bottom for seven seconds, pause it on hover and focus, and combine several into a count. Dismissing it leaves the notification as it was.

## Page pattern

Every page answers one question in the first screen: what do I do next? Build it from `components/ui/Page.tsx` and `components/ui/ActionTicket.tsx` in this order, and leave out what doesn't apply.

1. `Page` sets the container: `wide` for boards and tables, `default` for most pages, `narrow` for a single form.
2. `PageHeader` has the title, at most one sentence, and the main action. No eyebrow above the title, no greeting, no decorative image. A way back goes in `back`.
3. `ActionTicket` is the lime ticket for a step that blocks everything else, such as payout setup or an unverified email. At most one per page, and never for something optional.
4. The work itself: the list, form or order. What needs action comes first; finished things come last or collapse.
5. `DetailsGroup` with `DetailsRow` holds explanations, rules, history and questions, closed by default, at the end.

- **One primary action.** A page, a card and a dialog each have a single `tt-primary`. Everything else is `tt-secondary` or a text link. Name the button after what happens: "Continue with Stripe", not "Submit".
- **Say it once.** Remove text that repeats a title, label or button, or that describes the page instead of helping. Never hide a deadline, price, fee, error, legal term or a consequence that can't be undone; those stay visible next to the action.
- **Stats earn their place.** Use `Stats` for up to four numbers that lead to an action. Leave the row out when every number is zero.
- **Empty means a start.** `EmptyState` says what will appear and offers the way to get there. Leave out an empty side panel altogether.
- **Status has a chip** (`tt-chip` with a tone and `tt-dot`), with the same word everywhere.

## Dates

Never use a browser `date`, `time` or `datetime-local` input. `components/ui/DateTimePicker.tsx` is the field for a date with a time, and `Calendar` inside `PickerDialog` picks a day. Both open in the centre on a computer and as a sheet from the bottom on a phone. Lime marks the chosen day, a grey ring marks today, and a lime dot marks days that have something on them. Offer `shortcuts` when likely answers are known, such as "3 hours after the start". Always say whose time zone a time is in.

## Controls and motion

Use `tt-primary` for the main action, `tt-secondary` for alternatives and `tt-field` for text inputs, selects and textareas. Aim for at least 44px touch targets. Provide keyboard focus, an accessible name for every icon button and explicit validation messages.

Use 140–220ms transform or opacity transitions for movement. Let the action arrow move a few pixels. Keep the receipt inline on the event page. Avoid continuous effects, viewport-wide blur and animating dimensions. Support reduced motion. Target 60 fps and verify on actual devices before claiming performance.

## Release checks

Check 360px, 768px and desktop, keyboard-only use, reduced motion and Mexican Spanish, English and Brazilian Portuguese. Test long titles, different venue time zones, fractional MXN, empty inventory, filtered inventory, own listings, disabled sales and recoverable errors. Verify payment and transfer states in a sandbox. The theme does not authorize live transactions.

## Discovery and task pages

The landing page at `/` introduces resale, links to buying and selling, and shows inventory. The buyer view at `/resale` keeps the schedule prominent. Both use the same event rail, date, city, all-in MXN budget and sorting. Render 12 listings per page. Reset the page on filter changes. Preserve the remaining filters in navigation and expose the selected option to screen readers.

Category artwork uses two four-print atlases. Always pair the illustration with a translated label. Use the seller's category, with Other for older inventory. The ticket print stays consistent across receipts and history. Avoid interpreting poster colors as availability or trust indicators.

Keep seller status controls next to the owner's listings. In purchase history, keep buying and selling distinguishable and support direct links to a specific order. In operations, keep transfer evidence separate from claim decisions.

## Mobile implementation

Use `design-tokens.json` for the shared values and the included CSS for web behavior. Native sizes below are recommended starting points. Use points on iOS, dp on Android and scalable text on both.

| Element | Mobile specification |
| --- | --- |
| Header | White Inter Black wordmark with the lime ticket mark, spaced 0.28em apart |
| Event card | 16 outer gutter, 10 corner radius, 24–32 Anton title. Put the total below a dashed divider on narrow screens |
| Primary button | Lime fill, dark label, 15 bold, 10 vertical and 20 horizontal padding |
| Secondary button | Transparent fill, white label, 1 solid #636468 border |
| Input | Persistent label, 16 text, 14 horizontal padding, error message below |
| Interaction | Minimum hit area 44 × 44 pt on iOS and 48 × 48 dp on Android. Allow controls to grow with text |

Respect safe areas and keyboard insets. Keep prices readable at large text sizes by wrapping the surrounding content. Announce selection, loading and errors. Suppress decorative motion when reduced motion is enabled.

### Flow details

- **Buyer** — Open `/resale/events/[slug]` without signing in. Share the event URL without the offer query. Preserve `?offer=…` through sign-in when buying and recheck availability before checkout.
- **Seller** — Show the asking price and expected payout together. After a sale, make the transfer deadline and next step visible before the order history.
- **Reviewer** — Group listings by event, venue, city and start time. Show the pending count and distinguish seats and sellers. Expand a listing to compare the ticket and purchase proof. For approval, confirm the checks and local end time. For rejection, explain what the seller needs to fix. Keep private documents inside the authorized review flow.

### Asset guide

Use `night-board.webp` for the masthead. Read each 2 × 2 image grid from left to right, top to bottom. The category order for `event-prints.webp` is concerts, other, comedy and family. For `category-prints.webp` it is theater, sports, nightlife and festivals. For individual ticket illustrations, follow the stable selection in `EventPrint.tsx`.

Anton and Geist Mono ship as TTF. The bundled Inter variable font is WOFF2 for web. Only ExtraBold is included as OTF. For native builds, obtain the Inter variable TTF from the font publisher or use the platform sans serif until available. Keep font licenses with the distributed assets.
