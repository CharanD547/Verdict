-- Defense in depth: immutable records cannot be updated or deleted (PostgreSQL).
-- Note: a superuser can still rewrite these tables; this is NOT WORM storage (RFC-001 §10).
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION '% is immutable', TG_TABLE_NAME; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER loan_version_immutable BEFORE UPDATE OR DELETE ON loan_version FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER artifact_immutable BEFORE UPDATE OR DELETE ON artifact FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER evaluation_immutable BEFORE UPDATE OR DELETE ON evaluation FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER decision_immutable BEFORE UPDATE OR DELETE ON decision FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER audit_event_immutable BEFORE UPDATE OR DELETE ON audit_event FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER rule_pack_immutable BEFORE UPDATE ON rule_pack FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
