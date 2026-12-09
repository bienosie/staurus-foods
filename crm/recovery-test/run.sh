#!/usr/bin/env bash
# One disposable, network-isolated cluster only. No live credentials.
set -euo pipefail
umask 077
export PGDATA=/rehearsal/data PGHOST=/rehearsal PGUSER=postgres PGDATABASE=postgres
export LC_ALL=C LANG=C
unset PGSERVICE PGSERVICEFILE PGPASSFILE PGPASSWORD PGOPTIONS PGHOSTADDR PGPORT
stage=initialisation
export TMPDIR=/rehearsal
export PGPORT=5432
cleanup() { pg_ctl -D "$PGDATA" -m immediate stop >/dev/null 2>&1 || true; }
trap cleanup EXIT
fail() {
  printf 'RECOVERY_CHECK_FAILED stage=%s\n' "$stage"
  # Only whitelist non-data compatibility diagnoses. Never print raw SQL or rows.
  if test -f /rehearsal/restore.log; then
    sed -nE 's/.*ERROR:  (role "[a-zA-Z0-9_]+" does not exist|extension "[a-zA-Z0-9_-]+" is not available|schema "[a-zA-Z0-9_]+" already exists).*/\1/p' /rehearsal/restore.log | head -3
  fi
  if test "${FOODS_FIXTURE_TEST:-}" = 'yes'; then
    for log in /rehearsal/init.log /rehearsal/server.log /rehearsal/roles.log /rehearsal/fixture.log /rehearsal/restore.log /rehearsal/verify.log; do
      if test -f "$log"; then tail -15 "$log"; fi
    done
  fi
  exit 1
}
trap fail ERR
test "$(id -u)" != 0
test "${FOODS_ISOLATED_RESTORE:-}" = 'yes'
test ! -e "$PGDATA"
initdb -D "$PGDATA" -U postgres --encoding=UTF8 --no-locale --auth=trust >/rehearsal/init.log 2>&1
pg_ctl -D "$PGDATA" -l /rehearsal/server.log -o "-k /rehearsal -c listen_addresses='' -c shared_preload_libraries=pg_stat_statements -c max_connections=20" -w start >/dev/null 2>&1
psql -X -q -v ON_ERROR_STOP=1 -f /kit/roles.sql >/rehearsal/roles.log 2>&1
archive=/backup.dump
if test "${FOODS_FIXTURE_TEST:-}" = 'yes'; then
  stage=fixture
  createdb -T template0 foods_fixture
  PGDATABASE=foods_fixture psql -X -q -v ON_ERROR_STOP=1 -f /kit/fixture.sql >/rehearsal/fixture.log 2>&1
  PGDATABASE=foods_fixture psql -X -q -v ON_ERROR_STOP=1 -f /kit/application.sql >>/rehearsal/fixture.log 2>&1
  if test "${FOODS_FIXTURE_CURRENT:-}" = 'yes'; then
    for migration in /kit/migrations/*.sql; do
      PGDATABASE=foods_fixture psql -X -q -v ON_ERROR_STOP=1 -f "$migration" >>/rehearsal/fixture.log 2>&1
    done
  fi
  PGDATABASE=foods_fixture psql -X -q -v ON_ERROR_STOP=1 -f /kit/seed.sql >>/rehearsal/fixture.log 2>&1
  pg_dump -Fc -d foods_fixture -f /rehearsal/fixture.dump
  archive=/rehearsal/fixture.dump
fi
stage=archive_inspection
pg_restore --list "$archive" >/rehearsal/toc.txt 2>/rehearsal/restore.log
test "$(grep -Ec ' TABLE public sf_(organisations|contacts|enquiries|samples|quotes|activities) ' /rehearsal/toc.txt)" = 6
test "$(grep -Ec ' TABLE sf_private (staff|intake_requests|audit_events) ' /rehearsal/toc.txt)" = 3
grep -Eq ' TABLE auth users ' /rehearsal/toc.txt
stage=complete_archive_restore
createdb -T template0 foods_restore
# No exclusions, ownership/ACL stripping, --clean, or live connection strings.
pg_restore --exit-on-error --single-transaction -d foods_restore "$archive" >/rehearsal/restore.log 2>&1
stage=data_and_permissions
PGDATABASE=foods_restore psql -X -qAt -v ON_ERROR_STOP=1 -f /kit/verify.sql >/rehearsal/report.json 2>/rehearsal/verify.log
if test "${FOODS_FIXTURE_TEST:-}" = 'yes'; then printf 'SYNTHETIC FIXTURE ONLY. Not an owner backup restore.\n'; fi
printf 'FOODS_LOCAL_RESTORE_REPORT_BEGIN\n'
cat /rehearsal/report.json
printf '\nFOODS_LOCAL_RESTORE_REPORT_END\n'
printf 'Complete archive restored; local database permission checks passed. Managed service recovery and source comparison remain outstanding.\n'
