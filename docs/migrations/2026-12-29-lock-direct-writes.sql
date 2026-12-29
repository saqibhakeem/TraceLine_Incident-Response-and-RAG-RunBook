-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
--
-- The anon key is public, so any signed-in user can call the database without the API.
-- The old "FOR ALL" policies let such a user add themselves to any team or become its leader.
-- After this, users can only read rows of their own teams. All writes go through the API.

BEGIN;

DROP POLICY IF EXISTS "Members see own memberships" ON team_members;
DROP POLICY IF EXISTS "Members see own teams" ON teams;
DROP POLICY IF EXISTS "Team isolation services" ON services;
DROP POLICY IF EXISTS "Team isolation documents" ON documents;
DROP POLICY IF EXISTS "Team isolation chunks" ON document_chunks;
DROP POLICY IF EXISTS "Team isolation incidents" ON incidents;
DROP POLICY IF EXISTS "Team isolation incident_events" ON incident_events;

CREATE POLICY "Members see own memberships" ON team_members
    FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "Members see own teams" ON teams
    FOR SELECT TO authenticated USING (id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid()));

CREATE POLICY "Team isolation services" ON services
    FOR SELECT TO authenticated USING (team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid()));

CREATE POLICY "Team isolation documents" ON documents
    FOR SELECT TO authenticated USING (team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid()));

CREATE POLICY "Team isolation chunks" ON document_chunks
    FOR SELECT TO authenticated USING (team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid()));

CREATE POLICY "Team isolation incidents" ON incidents
    FOR SELECT TO authenticated USING (team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid()));

CREATE POLICY "Team isolation incident_events" ON incident_events
    FOR SELECT TO authenticated USING (team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid()));

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON teams, team_members, services, documents, document_chunks, incidents, incident_events
    FROM anon, authenticated;

-- Old invite codes had only 9,000 possible endings, so they are replaced. Leaders share the new code.
UPDATE teams
SET invite_code = left(invite_code, 3) || '-' || upper(substr(new_code, 1, 4)) || '-' || upper(substr(new_code, 5, 4))
FROM (SELECT id AS team_id, gen_random_uuid()::text AS new_code FROM teams) AS codes
WHERE codes.team_id = teams.id AND invite_code ~ '^[A-Z]{3}-[0-9]{4}$';

CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_documents_team ON documents(team_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_document ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_incidents_team_detected ON incidents(team_id, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_incident_events_incident ON incident_events(incident_id, created_at);

COMMIT;
