-- Enable Row Level Security on every NOAH table.
--
-- All data access goes through the FastAPI backend, which enforces who can see
-- what. RLS with no policies means any other database role (for example
-- Supabase's public "anon" and "authenticated" API roles) can read and write
-- nothing. The backend keeps working because it connects as the table owner,
-- and owners bypass RLS unless FORCE is set (it is not, on purpose).
--
-- Safe to run more than once.

ALTER TABLE users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_papers        ENABLE ROW LEVEL SECURITY;
ALTER TABLE results            ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_attempts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempt_answers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE retake_approvals   ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempt_events     ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log          ENABLE ROW LEVEL SECURITY;
ALTER TABLE teachers           ENABLE ROW LEVEL SECURITY;
