PRAGMA foreign_keys=ON;
CREATE TABLE actors (
 id TEXT PRIMARY KEY NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('root','member')),
 active INTEGER NOT NULL CHECK(active IN (0,1))
) STRICT;
CREATE UNIQUE INDEX one_root ON actors(role) WHERE role='root';
CREATE TABLE workspaces (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991)
) STRICT;
CREATE TABLE memberships (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 actor_id TEXT NOT NULL REFERENCES actors(id),
 role TEXT NOT NULL CHECK(role IN ('manager','representative')),
 active INTEGER NOT NULL CHECK(active IN (0,1)),
 PRIMARY KEY(workspace_id,actor_id)
) STRICT;
CREATE TABLE planning_files (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 id TEXT NOT NULL,
 term TEXT NOT NULL CHECK(length(term) BETWEEN 1 AND 120),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 state TEXT NOT NULL CHECK(state IN ('active','archived')),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
 PRIMARY KEY(workspace_id,id),
 UNIQUE(id)
) STRICT;
CREATE TABLE scope_audit (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 revision INTEGER NOT NULL CHECK(revision>0),
 event_id TEXT NOT NULL UNIQUE,
 actor_id TEXT NOT NULL REFERENCES actors(id),
 actor_role TEXT NOT NULL CHECK(actor_role IN ('root','manager','representative')),
 at_utc TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('createWorkspace','grant','revoke','createFile','renameFile','archiveFile')),
 entity_id TEXT NOT NULL,
 file_id TEXT,
 before_value TEXT NOT NULL CHECK(json_valid(before_value)),
 after_value TEXT NOT NULL CHECK(json_valid(after_value)),
 changed_fields TEXT NOT NULL CHECK(json_valid(changed_fields)),
 PRIMARY KEY(workspace_id,revision),
 FOREIGN KEY(workspace_id,file_id) REFERENCES planning_files(workspace_id,id)
) STRICT;
CREATE TRIGGER audit_no_update BEFORE UPDATE ON scope_audit BEGIN SELECT RAISE(ABORT,'append-only audit'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON scope_audit BEGIN SELECT RAISE(ABORT,'append-only audit'); END;
