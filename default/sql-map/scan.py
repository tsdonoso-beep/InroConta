"""Read-only schema scan of a SQL Server instance.

Reads only system catalog views (structure, row counts, usage, module code); never table data.
Credentials come from .env.local next to this file (SQL_USER, SQL_PASSWORD).

  uv run --with pyodbc scan.py 192.168.2.218            # every database on the host
  uv run --with pyodbc scan.py 192.168.2.218 --probe    # only check login and list databases
  uv run --with pyodbc scan.py 192.168.2.223 --db Inroplas
"""

import argparse
import json
import sys
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import pyodbc

HERE = Path(__file__).resolve().parent
SYSTEM_DBS = {"master", "model", "msdb", "tempdb"}

SERVER_INFO = """
select @@servername as server_name, @@version as version,
       serverproperty('Edition') as edition, serverproperty('ProductVersion') as product_version,
       serverproperty('MachineName') as machine_name, serverproperty('InstanceName') as instance_name,
       serverproperty('Collation') as collation, suser_sname() as login_name,
       is_srvrolemember('sysadmin') as is_sysadmin
"""

DATABASES = """
select d.name, d.create_date, d.compatibility_level, d.state_desc, d.recovery_model_desc,
       d.collation_name, cast(sum(f.size) * 8.0 / 1024 as decimal(12, 1)) as size_mb,
       has_dbaccess(d.name) as has_access
from sys.databases d left join sys.master_files f on f.database_id = d.database_id
group by d.name, d.create_date, d.compatibility_level, d.state_desc, d.recovery_model_desc,
         d.collation_name, d.database_id
order by d.name
"""

PER_DB = {
    "tables": """
        select s.name as schema_name, t.name as table_name, t.create_date, t.modify_date,
               (select sum(p.rows