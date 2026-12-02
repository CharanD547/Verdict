-- Defense in depth: immutable records cannot be updated or deleted (SQLite).
CREATE TRIGGER loan_version_no_update BEFORE UPDATE ON loan_version BEGIN SELECT RAISE(ABORT, 'loan_version is immutable'); END;
CREATE TRIGGER loan_version_no_delete BEFORE DELETE ON loan_version BEGIN SELECT RAISE(ABORT, 'loan_version is immutable'); END;
CREATE TRIGGER artifact_no_update BEFORE UPDATE ON artifact BEGIN SELECT RAISE(ABORT, 'artifact is immutable'); END;
CREATE TRIGGER artifact_no_delete BEFORE DELETE ON artifact BEGIN SELECT RAISE(ABORT, 'artifact is immutable'); END;
CREATE TRIGGER evaluation_no_update BEFORE UPDATE ON evaluation BEGIN SELECT RAISE(ABORT, 'evaluation is immutable'); END;
CREATE TRIGGER evaluation_no_delete BEFORE DELETE ON evaluation BEGIN SELECT RAISE(ABORT, 'evaluation is immutable'); END;
CREATE TRIGGER decision_no_update BEFORE UPDATE ON decision BEGIN SELECT RAISE(ABORT, 'decision is immutable'); END;
CREATE TRIGGER decision_no_delete BEFORE DELETE ON decision BEGIN SELECT RAISE(ABORT, 'decision is immutable'); END;
CREATE TRIGGER audit_event_no_update BEFORE UPDATE ON audit_event BEGIN SELECT RAISE(ABORT, 'audit_event is append-only'); END;
CREATE TRIGGER audit_event_no_delete BEFORE DELETE ON audit_event BEGIN SELECT RAISE(ABORT, 'audit_event is append-only'); END;
CREATE TRIGGER rule_pack_no_update BEFORE UPDATE ON rule_pack BEGIN SELECT RAISE(ABORT, 'rule_pack is immutable after load'); END;
