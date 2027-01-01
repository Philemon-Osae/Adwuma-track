
# Adwuma Track

**Run your business. Track every cedi.**

Adwuma Track is an offline-first business management application designed for Ghanaian traders and small business owners.

## Vision

To make business management simple, accessible and reliable for every trader.

## Core Features

- Business management
- Sales tracking
- Branch-specific inventory with stock transfers and daily low-stock reminders
- Customer and debtor management
- Expense tracking
- Financial reports
- Offline transactions
- Central Sync Center for inventory, sales, customers, expenses, debtor repayments and business activity

## Technology Stack

- React Native
- Expo
- JavaScript
- Expo Router
- Supabase
- PostgreSQL
- AsyncStorage

## Expo SDK 58 development setup

Adwuma Track targets Expo SDK 58 for the Expo Go SDK 58 installed on the current test phone. The SDK 58 baseline uses React Native 0.88 and React 19.3. Use Node.js 22.13 or newer.

After cloning or pulling the latest repository changes, run these commands from the project root:

```bash
npm install
npx expo install --fix
npx expo-doctor@latest
npx expo install --check
npx expo lint
```

The Expo install fixer aligns Expo modules and supported native dependencies with the SDK version. Do not skip this step after changing SDK versions. Start the Metro server for a phone on a different network with:

```bash
npx expo start --tunnel
```

Expo Go is for development and feature checks. Verify both Android and iOS on physical devices; a successful dependency check is not a substitute for device testing. For production distribution, plan a development/production build rather than relying on Expo Go.

## Target Market

Small business owners, shopkeepers, retailers and traders in Ghana.

## Currency

Ghana Cedi (GH₵)

## Development Status

Frontend foundation and local business modules are in place. Phone authentication, cloud business linking, local-first business modules, manual Sync Center controls and event-driven automatic cloud retry are implemented; live device verification is still pending.

## Project Goal

Build a reliable, professional mobile business management platform.

## Supabase setup

The app uses the Adwuma Track Supabase project for authentication and cloud business records.

1. Install the project dependencies with `npm install`.
2. Copy `.env.example` to a local file named `.env`.
3. In Supabase, open Project Settings → API Keys and copy the Project URL and **publishable** key into the matching `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` entries.
4. Never put a Supabase secret key or service-role key in the mobile app or a committed file.
5. Restart Expo after changing environment variables with `npx expo start -c`.

Phone sign-up uses SMS verification. Phone sign-in uses the phone number and password. The Supabase project must have Phone provider enabled and a working SMS provider configured.

### First-run business onboarding

After phone verification or sign-in, an account with no business is routed to **Set up your business** before the dashboard opens. The owner enters the shop name, business type, contact name and optional location. Adwuma Track stores the local business profile, then creates a cloud business in GHS with the Africa/Accra timezone. A database trigger creates the authenticated owner's active membership and the business's active **Main branch** in the same transaction. The app verifies both records before marking setup complete. Existing accounts with a business go straight to their workspace; pending team invitations are accepted before this routing check. If the business lookup is temporarily unavailable, existing signed-in users can still enter the app and work with their local data.

The database setup is versioned in `supabase/business_onboarding_schema.sql`. The trigger function runs with a locked search path, verifies that the authenticated user is the business owner, and cannot be called directly by anon or authenticated clients. The live trigger has been verified, but a full sign-up-to-first-sale test still requires a real SMS-verified account and an Android device.

The app keeps working with local AsyncStorage data. To enable inventory backup, sign in, save your shop details under Profile, connect the business to Supabase, then open Stock and tap **Sync inventory to cloud** while online. To upload transactions, open Sales and tap **Sync sales to cloud**. Products and stock movements are uploaded to the active business and main branch. Stock balances are updated by the database movement trigger; the app does not upload a separate stock quantity.

Sales now have a manual cloud sync workflow. It uploads draft sales, item lines and cash/MoMo payments, then completes the sale so Supabase records the stock deduction. Credit sales are linked to a cloud customer and remain outstanding. Sale sync uses idempotency keys so retries can resume safely. Debtor repayments now have a manual cloud sync workflow. Repayments are allocated to the customer's oldest outstanding completed sales, and each allocation uses a persisted idempotency key so interrupted retries do not double-record the payment. Customer profiles now sync manually to the active business. A business-scoped client reference makes retries idempotent and links existing phone-matched cloud customers where possible. Customer email and address remain device-only because the current cloud customers table has no columns for them. Expenses use a dedicated business-scoped table with member-only row-level security and retry-safe idempotency keys. The SQL setup scripts are versioned in `supabase/expenses_schema.sql` and `supabase/customer_sync_schema.sql`. The Sync Center runs inventory, customers, sales, expenses and debtor repayments in dependency order. The app also retries the same dependency-ordered sync automatically once a signed-in user has an active cloud business and internet becomes available, and when the app returns to the foreground. It uses a single-flight guard and a short cooldown to avoid overlapping uploads. If a stage fails, later stages are skipped; local records remain pending for the next retry. This is foreground/event-driven retry, not a guaranteed operating-system background job while the app is closed or suspended. The Sync Center remains available for manual sync. Do not uninstall the app or clear its data as a substitute for a verified backup.


## Low-stock notifications

On the Inventory screen, enable daily low-stock alerts and grant notification permission. Adwuma Track schedules a local reminder for 6:00 AM when at least one product is at or below its configured low-stock threshold. The reminder is recalculated when stock is added, adjusted, purchased or sold, and when the Inventory screen is opened. Notifications are device-local; they do not require Supabase or internet access. Android may deliver best-effort scheduled notifications later than the exact minute depending on battery and system settings.


## Product barcode scanning

Products can store an optional barcode. Use the camera scanner when creating a product in Stock or selecting a product for a sale. Barcode values are checked for duplicates on the device and are unique per business in Supabase. The barcode is included in inventory cloud sync. Camera permission is requested when the scanner is opened; scanning uses Expo Camera and does not require an internet connection. Install dependencies with `npm install` after pulling the latest changes.


## Sales receipts

Every saved sale in the Sales screen has **Share PDF** and **Print** actions. Receipts are generated on the device from saved sale lines and the local business profile, so they can be produced offline. PDFs can be shared using Android's share sheet or sent to a compatible printer. Receipts show the recorded payment method; credit sales are clearly labelled as outstanding. The app does not calculate tax or make a tax-compliance claim on receipts.


## Sales returns and refunds

From a saved sale, choose **Return items**, select a sold line and enter a quantity. The app prevents returning more than the quantity originally sold (less earlier returns), restores stock locally, and records a `sale_return` stock movement with an optional reason. Cash and MoMo returns are recorded as refunds due; credit returns reduce the customer's outstanding balance. Reports calculate net sales and cost of goods after recorded returns. **Important:** return/refund financial records remain on this device and are not uploaded to Supabase. The returned-stock movement can sync to Supabase inventory as `sale_return`, but cloud sales totals and payments are not yet adjusted by the return.


## Suppliers and purchase payables

The Suppliers screen maintains a local supplier directory and calculates outstanding balances from stock purchases, amounts paid at purchase time, and later Cash/MoMo payments. When recording a stock purchase, leave **Amount paid now** blank to mark it fully paid, or enter a smaller amount to record a payable. A supplier name is required for purchases with an unpaid balance. Later payments cannot exceed the outstanding balance. Supplier records and payments are stored on this device and are not synced to Supabase yet.


### Supplier cloud sync

Supplier records, stock purchase payable records and later Cash/MoMo supplier payments can be synchronized to the active Supabase business. Open **Suppliers & Payables** and tap **Sync to cloud**, or use Sync Center. Sync uploads inventory first so purchase rows can reference cloud products, then uploads suppliers, purchase records and supplier payments. Each record receives a persisted idempotency key so retries do not duplicate cloud rows. Supplier tables use business-member read policies and owner/admin/manager write policies. Supplier records and payments remain available offline on the device. The database setup is in `supabase/supplier_sync_schema.sql`. Existing local purchases created before supplier tracking that do not have a supplier link are not uploaded as supplier payables.

Supplier payables are also visible on the Home dashboard and in Reports & Analytics. Reports separate stock purchases and supplier payments from operating expenses so inventory purchases are not accidentally counted twice in the estimated profit calculation. The supplier outstanding balance is an all-time balance.


### Restore cloud data onto a device

Open **Sync Center** and choose **Restore cloud data to this phone** while signed in and connected to the intended cloud business. The restore reads the active business and merges its cloud products, stock movement history, customers, completed sales and sale lines, expenses, suppliers, supplier purchases, supplier payments and debtor repayments into local storage. It paginates database reads and marks restored rows as already synced so a later upload does not create duplicate records.

Restore is additive: device-only records are retained, and existing cloud-linked records are refreshed from their cloud counterparts. It does not delete local records. Product quantities are restored per branch from the branch stock-balance table, with movement-ledger reconstruction as a fallback. Pending offline movements are preserved against their originating branch. Customer email/address fields and sales-return/refund details are not part of the current cloud schema and therefore are not restored. Restore only covers the currently selected cloud business. Test on a signed-in device before relying on it as a production migration or backup recovery procedure.


### Multiple businesses and local data isolation

Each selected cloud business now has a separate local workspace on the device. Switching businesses saves the outgoing workspace and loads the selected business's saved local records; a new business starts with an empty local workspace until cloud data is restored from Sync Center. When an account connects its first cloud business and has no previously selected cloud business, the existing offline records are adopted by that first business rather than discarded. The locally stored workspace includes products, stock movements, sales, expenses, customers, debtor repayments, suppliers, supplier payments, purchases and the business profile. Low-stock notification preference remains device-wide. Switch businesses from **Profile → Cloud business & backup**; then use **Sync Center → Restore cloud data to this phone** to download that business's cloud records. Test the switch and restore flow on a device before using it as a production multi-business migration.


### Branch management

The app now has a **Manage branches** shortcut on the dashboard. It lists active branches for the selected cloud business, lets an authorized business member create a branch with a name, code, address and phone number, and lets the user choose the active branch. The active branch is remembered separately for each cloud business. Existing Supabase branch policies control who may create branches. New cloud sales, stock movements, expenses, supplier purchases and supplier payments use the selected branch through the shared cloud workspace. The main branch is retained as the default when no branch has been selected.

**Current scope:** local stock quantities are now maintained separately for each selected branch. Existing unassigned local stock is migrated into the first selected cloud branch; newly selected branches start at zero. Cloud stock balances already use `(business, branch, product)` and are updated by the stock-movement trigger. Sync Center restores quantities per branch rather than summing all branches together.

### Multi-device stock and sync safety

Cloud stock is updated by the PostgreSQL stock-movement trigger using an atomic balance update for each business, branch and product. If two devices submit sales against the same remaining stock, the database serializes the balance updates; a movement that would make stock negative is rejected instead of silently overselling the cloud balance. Stock movements, sales and payments use business-scoped unique idempotency keys. The client now verifies that a duplicate-key response refers to the exact existing movement, sale or payment before treating a retry as successful. Sale completion is also re-read and confirmed before the device marks a sale as synced.

**Offline limitation:** while disconnected, each phone can only validate against its own last-known local stock. Two phones may both accept an offline sale that the combined stock cannot cover. When they reconnect, the cloud ledger accepts movements that fit and rejects the conflicting/insufficient movement; that sale remains pending for review and must not be treated as cloud-confirmed. For busy multi-device shops, keep devices online for sales or assign stock/branches so local selling limits do not depend on stale copies. This hardening has been statically reviewed against the live schema; simultaneous-device load testing still needs real devices and sample branch stock.

## Offline branch attribution

New offline sales, stock movements, returns, expenses, supplier purchases, supplier payments and debtor repayments capture the active cloud business and branch when the record is created. Sales, stock movements, expenses, supplier purchases and supplier payments sync to that original branch; if it cannot be verified in the selected business, sync stops instead of silently moving the record. Debtor repayments are allocated against the customer's oldest outstanding cloud sales, so the linked sale determines their branch accounting. Older records created before branch attribution was added continue to use the currently selected branch as a compatibility fallback. This protects new offline records when a user changes branches before reconnecting.


### Per-branch inventory and transfers

Inventory quantities are now branch-specific on the device. When a cloud branch is first selected, any legacy stock that predates branch tracking is adopted by that first branch; additional branches start with zero stock. Sales, purchases, returns and manual adjustments change only the selected/originating branch balance. Branch stock is included in each business's local workspace snapshot so switching businesses does not mix quantities. The **Transfer stock** dashboard action records a paired transfer-out and transfer-in movement, updates both local branch balances immediately, and queues both movements for cloud sync. Supabase's existing `stock_balances` table and movement trigger apply the matching branch-level balance changes. Restore now reads branch balances and preserves pending local movement deltas. **Branch-aware reports are now available:** choose All branches or an individual active branch in Reports & analytics. The combined view includes a branch performance comparison (sales, expenses and estimated net), while an individual view filters sales, expenses, purchases, supplier payables, debt balances and inventory valuation to that branch. Customer repayments are attributed to the original credit sales they settle, and supplier payments are allocated to the oldest unpaid supplier purchases so the branch balance is not based only on where cash was handed over. Records created before branch attribution are not silently assigned to a selected branch; the all-branches view includes them, and a single-branch view shows an unassigned-record warning. Reports continue to use on-device data; a full device-to-device concurrency test remains future work.


### Business activity log

The dashboard includes **Activity log**. It records local events for sales, sales returns, new products, manual stock adjustments, stock purchases, branch transfers, operating expenses, debtor repayments and supplier payments. Events capture the business, branch, signed-in actor ID, event time and a small set of action details; customer phone numbers and addresses are not copied into the audit metadata. Audit capture is best-effort and never blocks an offline business operation.

Activity events are queued in the selected business's local workspace and sync through Sync Center or the app's foreground/network retry. Each event has a client-generated idempotency UUID. Sync verifies the original actor and branch before upload; an event created under another or unavailable account stays pending rather than being attributed to the person who happens to sync it later. The Activity Log can show pending local events without an internet connection.

Supabase stores the events in `audit_logs` with row-level security: active business members can read their business's events, authenticated members can insert only events attributed to their own user ID, and there are no update or delete policies. The SQL is versioned in `supabase/audit_log_schema.sql`. The Activity Log resolves actor IDs to team member display names when the profile is available; older or unavailable profiles fall back to a shortened actor ID. This is an operational audit trail, not a legally certified accounting ledger.


### Team management and permissions

The dashboard's **Team management** screen lists current business members by profile name and role. Business owners and admins can invite a Ghana phone number as Staff or Manager; only the owner can assign Admin. Invitations expire after 14 days and are shared using the phone's share sheet (the app does not send invitation SMS automatically). The invitee must create or sign in to Adwuma Track with the same phone number; the app then accepts matching pending invitations after authentication. Owners/admins can change roles and suspend or restore other members. A member cannot change their own role, suspend themselves, or alter the owner account. Suspended members lose access to the business because membership checks require active status.

Supabase validates invitations and membership changes in authenticated database functions, not only in the screen. Team profiles expose only full name and avatar to active members of the same business. The existing database policies continue to separate roles: staff can record sales and approved day-to-day entries; managers can manage products, stock movements, suppliers and branches; admins can manage team membership and business settings; the owner retains full control. Admins cannot promote themselves or other users to owner/admin, and only the owner can manage another admin. SQL setup is in `supabase/team_management_schema.sql`.

Members can update their own display name from Team management. The Activity Log now resolves recorded actor IDs to profile names where the member profile is available. This is a team-access foundation; it does not yet provide per-action custom permission toggles or automated SMS delivery for invitations.


### In-app system health checks

The hidden route `/(tabs)/health` is available from the dashboard's **System health** shortcut. It runs read-only checks for internet reachability, Supabase environment configuration, signed-in session, cloud business availability, active branch, business membership, local data access and likely pending sync records. It does not write test records or change business data. A passing check is not proof of SMS delivery, payment processing, background sync or multi-device concurrency; those still need device-based acceptance tests. The implementation is in `utils/healthCheck.js` and `app/(tabs)/health.js`.


### Guided acceptance testing

The dashboard includes **Acceptance testing**, a manual checklist for the first-time user journey: SMS phone verification, business setup, owner membership and main branch, product creation, a small cash sale, branch stock deduction, cloud sync and final health checks. It also has separate physical-device verification steps for Android and iOS using Expo Go, including navigation/layout, camera scanning, PDF sharing/printing and local notifications. Each step links to the relevant app screen and can be marked passed, needs fixing or not tested. Progress is stored locally on the device. The checklist does not generate test records, send OTPs, or certify the app automatically. Use a dedicated test account and test business because any sales or products created during the test are real business records. Implementation: `app/(tabs)/acceptance.js`.


## iOS and Android testing with Expo Go

Adwuma Track is being developed for **both Android and iOS** using React Native and Expo. The project is being upgraded to Expo SDK 58 to match the installed Expo Go client. SDK 58 uses React Native 0.88 and React 19.3. The dependency installation and device checks are still required before this upgrade can be considered verified.

### Test on a physical phone

1. Install **Expo Go** from Google Play on Android or the Apple App Store on iPhone.
2. On the development computer, use Node.js 22.13 or newer, install dependencies with `npm install`, align Expo packages with `npx expo install --fix`, run `npx expo-doctor`, then start the project with `npm run start:tunnel`.
3. Connect the phone and development computer to the same Wi-Fi network, then scan the QR code shown by Expo. On Android, scan it from Expo Go; on iPhone, use the Camera app or Expo Go QR scanner.
4. The tunnel command is also available as `npx expo start --tunnel`.
5. Test the same journeys separately on an Android device and an iPhone. Record platform-specific issues in the Acceptance testing screen/issues list.

The `npm run android` and `npm run ios` scripts ask Expo to open the project on the respective platform when that platform's simulator/tooling is available. A physical iPhone can still load the QR code from Expo Go without a Mac-based iOS build for ordinary Expo Go-compatible testing.

### Expo Go limitations

Expo Go is the preferred first testing target, but it is not identical to a production app binary. Some native features, remote push-notification capabilities, and custom native code may require a development build or production build later. Adwuma Track must not be treated as iOS/Android verified until the key flows have been tested on actual devices on both platforms. Camera/barcode scanning, local notifications, printing/sharing, SMS authentication and background behavior need explicit device checks; availability and behavior can differ by OS and Expo Go version.
