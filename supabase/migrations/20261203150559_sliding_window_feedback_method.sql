-- Add inference provenance without rewriting existing feedback.
-- Migration transaction and ledger registration are owned by the runner.
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.user_reports add column inference_method text
  constraint reports_inference_method_valid
  check (inference_method is null or inference_method = 'sliding-window-v1');

-- Keep the existing function owner, privileges, signature and service-role gate.
-- Old requests omit the method and continue to store null.
create or replace function report_security.ingest_feedback(p_payload jsonb, p_challenge_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  probs jsonb; k text; v numeric; total numeric := 0; best numeric := -1;
  top_label text; bucket_name text; bucket_start timestamptz; cap integer; used integer;
  pct numeric;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise insufficient_privilege using message = 'Server-only feedback ingestion';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Invalid feedback'; end if;
  if (select count(*) from jsonb_object_keys(p_payload)) <> (case when p_payload ? 'inference_method' then 8 else 7 end)
    or not (p_payload ?& array['reported_text','ai_probability','user_expected_label','status','model_id','category','probabilities'])
    or (p_payload ? 'inference_method' and p_payload->>'inference_method' is distinct from 'sliding-window-v1')
  then raise exception 'Invalid feedback fields'; end if;
  if jsonb_typeof(p_payload->'reported_text') <> 'string'
    or jsonb_typeof(p_payload->'ai_probability') <> 'number'
    or p_payload->>'status' is distinct from 'pending'
    or p_payload->>'model_id' is distinct from 'thai-en-w8a32-4baa5cb331f6-v1'
    or p_payload->>'user_expected_label' is null or p_payload->>'user_expected_label' not in ('Human','AI-Generated')
  then raise exception 'Invalid feedback values'; end if;
  probs := p_payload->'probabilities';
  if jsonb_typeof(probs) is distinct from 'object' then raise exception 'Invalid probabilities'; end if;
  if (select count(*) from jsonb_object_keys(probs)) <> 4
    or not (probs ?& array['human','gpt','gemini','other']) then raise exception 'Invalid probabilities'; end if;
  foreach k in array array['human','gpt','gemini','other'] loop
    if jsonb_typeof(probs->k) <> 'number' then raise exception 'Invalid probability'; end if;
    v := (probs->>k)::numeric;
    if v < 0 or v > 1 then raise exception 'Invalid probability'; end if;
    total := total + v;
    if v > best then best := v; top_label := k; end if;
  end loop;
  pct := (p_payload->>'ai_probability')::numeric;
  if abs(total - 1) > 0.000001 or abs(pct - (1 - (probs->>'human')::numeric) * 100) > 0.0001
    or p_payload->>'category' is distinct from top_label then raise exception 'Inconsistent prediction'; end if;
  if p_challenge_hash is null or p_challenge_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid receipt'; end if;

  insert into report_security.used_challenges(token_hash) values(p_challenge_hash)
    on conflict do nothing;
  if not found then raise exception sqlstate 'PT409' using message = 'Verification already consumed'; end if;
  -- Global atomic caps, independent of localStorage/IP headers/process restarts.
  -- UPSERT locks serialize competing requests. Any failure rolls back both counters.
  foreach bucket_name in array array['minute','hour'] loop
    bucket_start := date_trunc(bucket_name, statement_timestamp());
    cap := case when bucket_name = 'minute' then 10 else 100 end;
    insert into report_security.feedback_windows as w(bucket, starts_at, submissions)
      values(bucket_name, bucket_start, 1)
      on conflict(bucket, starts_at) do update set submissions = w.submissions + 1
        where w.submissions < cap
      returning submissions into used;
    if not found then raise exception sqlstate 'PT429' using message = 'Feedback limit reached'; end if;
  end loop;
  insert into public.user_reports(reported_text, ai_probability, user_expected_label, status,
      model_id, model_category, model_probabilities, inference_method)
  values(p_payload->>'reported_text', pct, p_payload->>'user_expected_label', 'pending',
      p_payload->>'model_id', top_label, probs, p_payload->>'inference_method');
end;
$$;
