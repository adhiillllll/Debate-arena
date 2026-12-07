-- Run as the Supabase database owner. Keep direct server access available.
BEGIN;

CREATE SCHEMA IF NOT EXISTS opposay_private;
REVOKE ALL ON SCHEMA opposay_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA opposay_private TO authenticated;

-- Membership checks bypass RLS to avoid recursion between debates and participants.
CREATE OR REPLACE FUNCTION opposay_private.can_read_debate(target uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.debates AS debate
    WHERE debate.id = target AND (
      debate.visibility = 'PUBLIC' OR debate."hostId" = auth.uid() OR EXISTS (
        SELECT 1 FROM public.debate_participants AS seat
        WHERE seat."debateId" = debate.id AND seat."userId" = auth.uid()
          AND seat.status = 'APPROVED'
      )
    )
  )
$$;

CREATE OR REPLACE FUNCTION opposay_private.can_manage_report(target uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.debates AS debate
    WHERE debate.id = target AND (
      debate."hostId" = auth.uid() OR EXISTS (
        SELECT 1 FROM public.debate_participants AS seat
        WHERE seat."debateId" = debate.id AND seat."userId" = auth.uid()
          AND seat.status = 'APPROVED' AND seat.role = 'MODERATOR'
      )
    )
  )
$$;

ALTER FUNCTION opposay_private.can_read_debate(uuid) OWNER TO postgres;
ALTER FUNCTION opposay_private.can_manage_report(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION opposay_private.can_read_debate(uuid), opposay_private.can_manage_report(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION opposay_private.can_read_debate(uuid), opposay_private.can_manage_report(uuid) TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debate_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debate_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debate_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debate_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debate_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factual_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fact_check_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fact_check_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debate_topic_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debate_precheck_submissions ENABLE ROW LEVEL SECURITY;

-- Remove direct grants, including any earlier column grants. Preserve server role grants.
DO $$
DECLARE
  table_name text;
  columns text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['profiles', 'debates', 'debate_comments', 'debate_participants', 'debate_rounds', 'transcripts', 'votes', 'debate_reports', 'evidence_sources', 'evidence_chunks', 'debate_evidence', 'factual_claims', 'fact_check_results', 'fact_check_evidence', 'debate_topic_briefs', 'debate_precheck_submissions']
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', table_name);
    SELECT string_agg(quote_ident(attname), ', ') INTO columns
    FROM pg_attribute WHERE attrelid = format('public.%I', table_name)::regclass
      AND attnum > 0 AND NOT attisdropped;
    EXECUTE format('REVOKE ALL (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated', columns, table_name);
  END LOOP;
END
$$;

GRANT SELECT (id, username, "displayName", "avatarUrl", "createdAt", "updatedAt") ON public.profiles TO authenticated;
GRANT UPDATE (username, "displayName", "avatarUrl") ON public.profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.debates TO authenticated;
GRANT SELECT ON public.debates,
  public.debate_comments,
  public.debate_participants,
  public.debate_rounds,
  public.transcripts,
  public.votes,
  public.debate_evidence,
  public.factual_claims,
  public.debate_topic_briefs,
  public.debate_reports,
  public.evidence_sources,
  public.evidence_chunks,
  public.fact_check_results,
  public.fact_check_evidence TO authenticated;

-- Restrictive guards prevent an older permissive policy from widening access.
DROP POLICY IF EXISTS opposay_read ON public.profiles;
DROP POLICY IF EXISTS opposay_read_guard ON public.profiles;
CREATE POLICY opposay_read ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY opposay_read_guard ON public.profiles AS RESTRICTIVE FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS opposay_read ON public.debates;
DROP POLICY IF EXISTS opposay_read_guard ON public.debates;
CREATE POLICY opposay_read ON public.debates FOR SELECT TO authenticated USING (opposay_private.can_read_debate(id));
CREATE POLICY opposay_read_guard ON public.debates AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate(id));

DROP POLICY IF EXISTS opposay_read ON public.debate_comments;
DROP POLICY IF EXISTS opposay_read_guard ON public.debate_comments;
CREATE POLICY opposay_read ON public.debate_comments FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));
CREATE POLICY opposay_read_guard ON public.debate_comments AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));

DROP POLICY IF EXISTS opposay_read ON public.debate_participants;
DROP POLICY IF EXISTS opposay_read_guard ON public.debate_participants;
CREATE POLICY opposay_read ON public.debate_participants FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));
CREATE POLICY opposay_read_guard ON public.debate_participants AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));

DROP POLICY IF EXISTS opposay_read ON public.debate_rounds;
DROP POLICY IF EXISTS opposay_read_guard ON public.debate_rounds;
CREATE POLICY opposay_read ON public.debate_rounds FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));
CREATE POLICY opposay_read_guard ON public.debate_rounds AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));

DROP POLICY IF EXISTS opposay_read ON public.transcripts;
DROP POLICY IF EXISTS opposay_read_guard ON public.transcripts;
CREATE POLICY opposay_read ON public.transcripts FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));
CREATE POLICY opposay_read_guard ON public.transcripts AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));

DROP POLICY IF EXISTS opposay_read ON public.votes;
DROP POLICY IF EXISTS opposay_read_guard ON public.votes;
CREATE POLICY opposay_read ON public.votes FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));
CREATE POLICY opposay_read_guard ON public.votes AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));

DROP POLICY IF EXISTS opposay_read ON public.debate_evidence;
DROP POLICY IF EXISTS opposay_read_guard ON public.debate_evidence;
CREATE POLICY opposay_read ON public.debate_evidence FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));
CREATE POLICY opposay_read_guard ON public.debate_evidence AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));

DROP POLICY IF EXISTS opposay_read ON public.factual_claims;
DROP POLICY IF EXISTS opposay_read_guard ON public.factual_claims;
CREATE POLICY opposay_read ON public.factual_claims FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));
CREATE POLICY opposay_read_guard ON public.factual_claims AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));

DROP POLICY IF EXISTS opposay_read ON public.debate_topic_briefs;
DROP POLICY IF EXISTS opposay_read_guard ON public.debate_topic_briefs;
CREATE POLICY opposay_read ON public.debate_topic_briefs FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));
CREATE POLICY opposay_read_guard ON public.debate_topic_briefs AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId"));

DROP POLICY IF EXISTS opposay_read ON public.debate_reports;
DROP POLICY IF EXISTS opposay_read_guard ON public.debate_reports;
CREATE POLICY opposay_read ON public.debate_reports FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId") AND ("isPublished" OR opposay_private.can_manage_report("debateId")));
CREATE POLICY opposay_read_guard ON public.debate_reports AS RESTRICTIVE FOR SELECT TO authenticated USING (opposay_private.can_read_debate("debateId") AND ("isPublished" OR opposay_private.can_manage_report("debateId")));

DROP POLICY IF EXISTS opposay_read ON public.evidence_sources;
DROP POLICY IF EXISTS opposay_read_guard ON public.evidence_sources;
CREATE POLICY opposay_read ON public.evidence_sources FOR SELECT TO authenticated USING (true);
CREATE POLICY opposay_read_guard ON public.evidence_sources AS RESTRICTIVE FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS opposay_read ON public.evidence_chunks;
DROP POLICY IF EXISTS opposay_read_guard ON public.evidence_chunks;
CREATE POLICY opposay_read ON public.evidence_chunks FOR SELECT TO authenticated USING (true);
CREATE POLICY opposay_read_guard ON public.evidence_chunks AS RESTRICTIVE FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS opposay_read ON public.fact_check_results;
DROP POLICY IF EXISTS opposay_read_guard ON public.fact_check_results;
CREATE POLICY opposay_read ON public.fact_check_results FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.factual_claims AS claim WHERE claim.id = "claimId"));
CREATE POLICY opposay_read_guard ON public.fact_check_results AS RESTRICTIVE FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.factual_claims AS claim WHERE claim.id = "claimId"));

DROP POLICY IF EXISTS opposay_read ON public.fact_check_evidence;
DROP POLICY IF EXISTS opposay_read_guard ON public.fact_check_evidence;
CREATE POLICY opposay_read ON public.fact_check_evidence FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.fact_check_results AS result WHERE result.id = "factCheckResultId"));
CREATE POLICY opposay_read_guard ON public.fact_check_evidence AS RESTRICTIVE FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.fact_check_results AS result WHERE result.id = "factCheckResultId"));

DROP POLICY IF EXISTS opposay_update ON public.profiles;
DROP POLICY IF EXISTS opposay_update_guard ON public.profiles;
CREATE POLICY opposay_update ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY opposay_update_guard ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS opposay_insert ON public.debates;
DROP POLICY IF EXISTS opposay_insert_guard ON public.debates;
CREATE POLICY opposay_insert ON public.debates FOR INSERT TO authenticated WITH CHECK ("hostId" = auth.uid());
CREATE POLICY opposay_insert_guard ON public.debates AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ("hostId" = auth.uid());

DROP POLICY IF EXISTS opposay_update ON public.debates;
DROP POLICY IF EXISTS opposay_update_guard ON public.debates;
CREATE POLICY opposay_update ON public.debates FOR UPDATE TO authenticated USING ("hostId" = auth.uid()) WITH CHECK ("hostId" = auth.uid());
CREATE POLICY opposay_update_guard ON public.debates AS RESTRICTIVE FOR UPDATE TO authenticated USING ("hostId" = auth.uid()) WITH CHECK ("hostId" = auth.uid());

DROP POLICY IF EXISTS opposay_delete ON public.debates;
DROP POLICY IF EXISTS opposay_delete_guard ON public.debates;
CREATE POLICY opposay_delete ON public.debates FOR DELETE TO authenticated USING ("hostId" = auth.uid());
CREATE POLICY opposay_delete_guard ON public.debates AS RESTRICTIVE FOR DELETE TO authenticated USING ("hostId" = auth.uid());

-- Precheck submissions are private and remain accessible through authorized server routes.
-- Profiles in the current Prisma schema omit email. Cover installations with a legacy column too.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'email'
  ) THEN
    REVOKE SELECT (email) ON public.profiles FROM anon, authenticated;
  END IF;
END
$$;

COMMIT;
