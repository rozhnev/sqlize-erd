# Fixtures

`getSchema()` output from sqlize.online sample databases, taken on 2026-12-13 with the
public MCP endpoint (`https://api.sqlize.online/mcp`, tool `describe_database`).
File name = sqlize `sql_version`. `weird-names.json` is handmade (escaping and edge cases).

Known backend gaps visible here (to fix in sqlize-api, not in the library):

- `pk` is reported only by MySQL/MariaDB; other engines say `false` for every column.
- Firebird composite FKs come back as a cross product: `EMPLOYEE (JOB_CODE, JOB_GRADE,
  JOB_COUNTRY) -> JOB` is 9 rows instead of 3.
- `psql18demo` (and the other PostgreSQL samples) return no foreign keys.
- PostgreSQL types lose their length (`character` instead of `character(3)`).
