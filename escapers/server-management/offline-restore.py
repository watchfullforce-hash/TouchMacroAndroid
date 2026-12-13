#!/usr/bin/env python3
"""Offline, single-server SQLite restoration. Never starts/stops a service."""
import argparse
import fcntl
import os
from pathlib import Path
import re
import shutil
import sqlite3
import stat
import subprocess
import tempfile
import time

def regular(path):
    path = Path(path).absolute()
    if path.is_symlink() or not path.is_file() or path.resolve() != path:
        raise ValueError("Use an existing regular file with a canonical, non-symlink path.")
    if any(Path(str(path)+suffix).exists() or Path(str(path)+suffix).is_symlink()
           for suffix in ("-wal", "-shm", "-journal")):
        raise ValueError("SQLite sidecar exists; stop and checkpoint cleanly. Never delete it blindly.")
    return path

def inspect_db(path, guild):
    path = regular(path)
    with sqlite3.connect(path.as_uri()+"?mode=ro&immutable=1", uri=True) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA trusted_schema=OFF")
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite integrity check failed.")
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {"events", "sources"}.issubset(tables):
            raise ValueError("Not an Escapers database.")
        found = False
        for name in sorted(tables):
            quoted = '"' + name.replace('"', '""') + '"'
            columns = {r[1] for r in db.execute("PRAGMA table_info("+quoted+")")}
            if "guild" not in columns:
                continue
            if db.execute("SELECT 1 FROM "+quoted+" WHERE guild IS NOT NULL AND CAST(guild AS TEXT)<>? LIMIT 1",(guild,)).fetchone():
                raise ValueError("Database contains data for another guild.")
            if db.execute("SELECT 1 FROM "+quoted+" WHERE CAST(guild AS TEXT)=? LIMIT 1",(guild,)).fetchone():
                found = True
        if not found:
            raise ValueError("No matching guild data found; manual review required.")
    return path

def check_service(service):
    if not re.fullmatch(r"[A-Za-z0-9_.@-]+\.service", service) or service.startswith("-"):
        raise ValueError("Specify the exact systemd service supervising this bot.")
    result = subprocess.run(["systemctl","show",service,"--property=LoadState,ActiveState,SubState,MainPID"],capture_output=True,text=True,timeout=10,check=True)
    values = dict(line.split("=",1) for line in result.stdout.splitlines() if "=" in line)
    if values.get("LoadState") != "masked" or values.get("ActiveState") != "inactive" or values.get("MainPID") != "0":
        raise ValueError("The confirmed bot service must be stopped and masked before apply. No service changes were made.")

def copy_fsync(src, dest, mode=0o600, owner=None):
    with open(src,"rb") as inp, open(dest,"xb") as out:
        os.fchmod(out.fileno(),mode)
        if owner is not None:
            os.fchown(out.fileno(),*owner)
        shutil.copyfileobj(inp,out,1024*1024)
        out.flush()
        os.fsync(out.fileno())

def identity(path):
    s=path.stat()
    return s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns

def restore(database, backup, guild, service, apply=False, confirm="", service_check=check_service):
    if not re.fullmatch(r"\d{17,20}",guild):
        raise ValueError("Enter the configured Discord server ID.")
    database,backup=regular(database),regular(backup)
    if database.name!="escapers.sqlite" or os.path.samefile(database,backup):
        raise ValueError("Choose the live escapers.sqlite and a different backup.")
    inspect_db(database,guild)
    inspect_db(backup,guild)
    if not apply:
        return "Validation passed. Dry run only; database untouched."
    if confirm!="RESTORE":
        raise ValueError("Apply requires --confirm RESTORE.")
    service_check(service)
    lock_path=database.parent/".escapers-restore.lock"
    fd=os.open(lock_path,os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600)
    try:
        fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        regular(database);regular(backup)
        before=identity(database)
        current=database.stat()
        stamp=str(time.time_ns())
        saved=database.parent/("escapers-pre-restore-"+stamp+".sqlite")
        with tempfile.TemporaryDirectory(prefix=".escapers-restore-",dir=database.parent) as staging:
            candidate=Path(staging)/"candidate.sqlite"
            copy_fsync(backup,candidate,stat.S_IMODE(current.st_mode),(current.st_uid,current.st_gid))
            inspect_db(candidate,guild)
            copy_fsync(database,saved)
            inspect_db(saved,guild)
            service_check(service)
            regular(database)
            if identity(database)!=before:
                raise ValueError("Live database changed during recovery. Aborted.")
            os.replace(candidate,database)
            dir_fd=os.open(database.parent,os.O_RDONLY|os.O_DIRECTORY)
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)
        return "Restored while offline. Previous database preserved at "+str(saved)+". Verify configuration before unmasking and starting the bot."
    finally:
        os.close(fd)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--database",required=True)
    p.add_argument("--backup",required=True)
    p.add_argument("--guild",required=True)
    p.add_argument("--service",required=True)
    p.add_argument("--apply",action="store_true")
    p.add_argument("--confirm",default="")
    a=p.parse_args()
    try:
        print(restore(a.database,a.backup,a.guild,a.service,a.apply,a.confirm))
    except (OSError,ValueError,sqlite3.Error,subprocess.SubprocessError) as e:
        p.exit(1,"Recovery refused: "+str(e)+"\n")
if __name__=="__main__":
    main()
