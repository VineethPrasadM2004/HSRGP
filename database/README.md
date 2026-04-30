# Database – Report Generation Platform

## Setup

1. **Start PostgreSQL (Docker)**

   From project root:

   ```bash
   docker-compose -f database/docker-compose.yml up -d
   ```

2. **Run schema**  
   Schema runs automatically via `docker-entrypoint-initdb.d/01-schema.sql` on first start.  
   To apply manually:

   ```bash
   PGPASSWORD=reportpass psql -h localhost -U reportuser -d reportdb -f database/schema.sql
   ```

3. **Seed data**

   ```bash
   cd database/seed
   npm install
   npm run seed
   ```

   Connection (defaults): `localhost:5432`, database `reportdb`, user `reportuser`, password `reportpass`.  
   Override with `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`.

## Target row counts

| Table                      | Rows    |
|---------------------------|--------|
| users                     | 10,000 |
| teams                     | 100    |
| employees                 | 8,000  |
| employee_employment_details | ~25k |
| employee_salary_history   | ~24k   |
| employee_performance_history | ~40k |
| employee_leave_records    | ~80k   |
| employee_bank_details     | 8,000  |
| report_templates          | 15     |
| report_jobs               | 50,000 |
| generated_reports         | 40,000 |
| report_dependencies       | 2,000  |
