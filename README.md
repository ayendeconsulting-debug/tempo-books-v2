# AYENDE CX Bookkeeping - Tax-Ready Reporting Application

Multi-tenant bookkeeping system with double-entry accounting enforcement.

## Features

 **Double-Entry Accounting Engine**
- Automatic balance validation (debits MUST equal credits)
- Multi-tenant support
- Auto-generated journal entry numbers (JE-YYYY-00001)
- Trial balance calculation
- Accounting integrity verification

 **Chart of Accounts**
- 17 default accounts (Assets, Liabilities, Equity, Revenue, Expenses)
- Account hierarchy support
- System and custom accounts

 **API Endpoints**
- Account management (6 endpoints)
- Journal entries (5 endpoints)
- Ledger & reporting (4 endpoints)

## Tech Stack

- **Backend:** NestJS + TypeScript
- **Database:** PostgreSQL 16
- **ORM:** TypeORM

## Quick Start

See full documentation in `/docs` folder.

### Installation
```bash
cd apps/api
npm install
cp .env.example .env
npm run start:dev
```

## Development Status

 Phase 1 Complete - Double-entry accounting engine working
 Phase 2 Planned - Import & classification
 Phase 3 Planned - Tax & reporting
 Phase 4 Planned - Frontend

## License

MIT

## Archived: Accountant portal

The accountant firm portal (firms, firm staff and clients, access requests,
firm Smart Match, accountant audit log, white-label subdomains, metered
accountant billing and the web `(accountant)` routes) was removed from v2 in
Phase 40.2. The full code is preserved, unchanged, at:

- Branch `archive/accountant-portal`
- Tag `v2-pre-40.2` (staging head before removal)

Migration `DropAccountantPortal1796497676352` drops the firm tables and
`businesses.created_by_firm_id`; its `down()` recreates the empty tables.
v2 keeps the per-business `accountant` and `viewer` roles (`business_users`)
and the roles guard; owners invite their accountant from Settings.
