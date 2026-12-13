# Escapers host recovery

The optional ESCAPERS_WATCHDOG_EXIT=1 setting exits with code 75 after ten minutes continuously disconnected. It is disabled by default. Confirm the exact host supervisor, restart policy and graceful stop behavior in a test environment before enabling it. For systemd directly supervising Node, consider Restart=on-failure and RestartSec=30s with bounded restart limits. Do not apply blindly to the update manager. An external monitor is still needed for a frozen event loop. No service changes are made by the website update.

## Offline restoration

The host-only Python 3 tool offline-restore.py validates the existing database and selected backup, checks matching single-server data and SQLite integrity, defaults to a dry run, and requires explicit confirmation for replacement. On apply, it preserves the old database, validates the staged replacement, checks the service twice and atomically replaces the database file. It refuses WAL/SHM/journal sidecars rather than deleting them. It does not start, stop, mask or unmask services.

1. Identify the actual Escapers service, database path, configured guild ID, and any separate updater/supervisor. Stop every process or job capable of opening or restarting the bot. Mask the confirmed bot service; check that it is inactive and that no other process has the database open. Do not assume the service name. A masked service is necessary but cannot prove unrelated processes are stopped.
2. Keep an external copy of the current data folder and backup. If SQLite sidecars exist, investigate and perform a proper clean checkpoint; never remove them just to bypass the tool.
3. Run the tool as the trusted host operator using the actual paths, guild and service, first without --apply. Example placeholder arguments: python3 offline-restore.py --database /ACTUAL/DATA/escapers.sqlite --backup /ACTUAL/BACKUP.sqlite --guild YOUR_GUILD_ID --service YOUR_BOT.service
4. After validation and after verifying all writers are stopped, repeat with --apply --confirm RESTORE. Keep the printed pre-restore path. No service is restarted automatically.
5. Inspect the restored configuration, then unmask/start the correct service and verify Discord connection and feature state. Screenshots and external configuration are separate. Database restoration cannot undo Discord messages, roles or other external effects.

The tool rejects empty or ambiguous guild databases for manual review. Use a disposable test instance first.
