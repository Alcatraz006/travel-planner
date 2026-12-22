BEGIN;
DO $$ BEGIN IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'Fixture shares require disposable local database'; END IF; END $$;
-- The only exception to the published-catalog rights gate is the explicitly synthetic Bali engine fixture.
-- Every read rechecks source classification, exact fixture region, names and accepted revision.
CREATE FUNCTION private.fixture_share_projection(rid uuid,tid uuid,times boolean) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('title',p.title_snapshot,'regionName','Bali','isPartial',r.validation_status='partial',
 'notice','Itinerary fixture lokal; bukan jadwal nyata atau navigasi.',
 'days',(SELECT jsonb_agg(jsonb_build_object('dayIndex',d.day_index,'flexible',d.day_status='flexible','items',
 (SELECT coalesce(jsonb_agg(jsonb_build_object('name',c.name_snapshot,'sequenceNo',i.sequence_no,
 'startMinute',CASE WHEN times THEN i.start_minute END,'visitMinutes',CASE WHEN times THEN i.visit_minutes END) ORDER BY i.sequence_no),'[]'::jsonb)
 FROM public.itinerary_items i JOIN public.revision_candidates c ON c.revision_id=i.revision_id AND c.destination_id=i.destination_id WHERE i.day_id=d.id)) ORDER BY d.day_index)
 FROM public.itinerary_days d WHERE d.revision_id=r.id))
 FROM public.itinerary_revisions r JOIN private.fixture_revision_payloads p ON p.revision_id=r.id
 JOIN public.trips t ON t.id=r.trip_id JOIN public.regions region ON region.id=t.region_id
 JOIN private.data_sources s ON s.id=region.source_id
 WHERE r.id=rid AND r.trip_id=tid AND region.id='10000000-0000-4000-8000-000000000001'
 AND s.id='10000000-0000-4000-8000-000000000001' AND s.source_type='synthetic_test' AND s.review_status='pending'
 AND (s.valid_until IS NULL OR s.valid_until>clock_timestamp())
 AND r.engine_version='fixture-v0.1' AND r.time_zone='Asia/Makassar'
 AND private.fixture_acceptable(p.proposal,r.partial_acknowledged)
 AND char_length(p.title_snapshot) BETWEEN 1 AND 120 AND p.title_snapshot !~ '[[:cntrl:]]' AND translate(p.title_snapshot,U&'\007F\0080\0081\0082\0083\0084\0085\0086\0087\0088\0089\008A\008B\008C\008D\008E\008F\0090\0091\0092\0093\0094\0095\0096\0097\0098\0099\009A\009B\009C\009D\009E\009F\202A\202B\202C\202D\202E\2066\2067\2068\2069','')=p.title_snapshot
 AND NOT EXISTS(SELECT 1 FROM public.revision_candidates c JOIN public.destinations d ON d.id=c.destination_id
 WHERE c.revision_id=r.id AND (c.source_id<>s.id OR d.source_id<>s.id OR d.region_id<>region.id OR c.name_snapshot<>d.name
 OR c.destination_id NOT IN ('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003')))
$$;
CREATE FUNCTION private.fixture_share_summary(s private.share_links) RETURNS jsonb LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',s.id,'revisionId',s.revision_id,'status',CASE WHEN s.revoked_at IS NOT NULL THEN 'revoked' WHEN s.expires_at<=clock_timestamp() THEN 'expired' ELSE 'active' END,'createdAt',s.created_at,'expiresAt',s.expires_at)
$$;
CREATE FUNCTION private.fixture_share_command(o uuid,op text,tid uuid,sid uuid,k text,h bytea,token bytea,b jsonb,cur uuid,lim integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s private.share_links%ROWTYPE; prev private.operation_keys%ROWTYPE; ids uuid[]; nextcur uuid; data jsonb; rid uuid; expiry timestamptz; operation_name text;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR o IS NULL OR op NOT IN ('list','create','revoke') OR lim NOT BETWEEN 1 AND 50 THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o::text,802));
 IF NOT private.fixture_actor_active(o,NULL) OR NOT EXISTS(SELECT 1 FROM public.trips t JOIN private.fixture_trip_drafts x ON x.trip_id=t.id WHERE t.id=tid AND t.owner_id=o) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF op='list' THEN
 IF cur IS NOT NULL AND NOT EXISTS(SELECT 1 FROM private.share_links WHERE id=cur AND owner_id=o AND trip_id=tid) THEN RETURN jsonb_build_object('kind','invalid_cursor'); END IF;
 SELECT array_agg(id ORDER BY created_at DESC,id DESC) INTO ids FROM (SELECT l.id,l.created_at FROM private.share_links l WHERE l.owner_id=o AND l.trip_id=tid AND (cur IS NULL OR (l.created_at,l.id)<(SELECT created_at,id FROM private.share_links WHERE id=cur)) ORDER BY l.created_at DESC,l.id DESC LIMIT lim+1) q;
 IF cardinality(ids)>lim THEN nextcur:=ids[lim]; END IF;
 SELECT coalesce(jsonb_agg(private.fixture_share_summary(l) ORDER BY l.created_at DESC,l.id DESC),'[]') INTO data FROM private.share_links l WHERE l.id=ANY(ids[1:lim]);
 RETURN jsonb_build_object('kind','ok','data',jsonb_build_object('items',data,'nextCursor',nextcur));
 END IF;
 IF k IS NULL OR k !~ '^[A-Za-z0-9._~-]{16,128}$' OR octet_length(h) IS DISTINCT FROM 32 THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 operation_name:=CASE WHEN op='create' THEN 'create_share' ELSE 'revoke_share' END;
 DELETE FROM private.operation_keys WHERE owner_id=o AND expires_at<=clock_timestamp();
 SELECT * INTO prev FROM private.operation_keys WHERE owner_id=o AND operation=operation_name AND idempotency_key=k;
 IF FOUND THEN
 IF prev.request_fingerprint<>h THEN RETURN jsonb_build_object('kind','conflict'); END IF;
 SELECT * INTO s FROM private.share_links WHERE id=prev.target_id AND owner_id=o AND trip_id=tid;
 IF NOT FOUND THEN RETURN jsonb_build_object('kind','missing'); END IF;
 RETURN jsonb_build_object('kind','replay','data',private.fixture_share_summary(s));
 END IF;
 IF (SELECT count(*) FROM private.operation_keys WHERE owner_id=o)>=1000 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 IF op='create' THEN
 rid:=(b->>'revisionId')::uuid; expiry:=(b->>'expiresAt')::timestamptz;
 IF NOT EXISTS(SELECT 1 FROM public.itinerary_revisions WHERE id=rid AND trip_id=tid) THEN RETURN jsonb_build_object('kind','missing'); END IF;
 IF expiry IS NULL OR expiry<=clock_timestamp() OR expiry>clock_timestamp()+interval '7 days' OR octet_length(token) IS DISTINCT FROM 32 OR jsonb_typeof(b->'includeTimes') IS DISTINCT FROM 'boolean' THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 IF private.fixture_share_projection(rid,tid,(b->>'includeTimes')::boolean) IS NULL THEN RETURN jsonb_build_object('kind','invalid'); END IF;
 IF (SELECT count(*) FROM private.share_links WHERE owner_id=o)>=100 THEN RETURN jsonb_build_object('kind','limited'); END IF;
 INSERT INTO private.share_links(owner_id,trip_id,revision_id,token_hash,projection_version,projection_policy,expires_at)
 VALUES(o,tid,rid,token,1,jsonb_build_object('includeTimes',(b->>'includeTimes')::boolean,'fixture',true),expiry) RETURNING * INTO s;
 ELSE
 UPDATE private.share_links SET revoked_at=coalesce(revoked_at,clock_timestamp()) WHERE id=sid AND owner_id=o AND trip_id=tid RETURNING * INTO s;
 IF NOT FOUND THEN RETURN jsonb_build_object('kind','missing'); END IF;
 END IF;
 INSERT INTO private.operation_keys(owner_id,operation,idempotency_key,request_fingerprint,target_id,result_code,expires_at)
 VALUES(o,operation_name,k,h,s.id,op,clock_timestamp()+interval '24 hours');
 RETURN jsonb_build_object('kind',CASE WHEN op='create' THEN 'created' ELSE 'ok' END,'data',private.fixture_share_summary(s));
END $$;
CREATE FUNCTION private.fixture_share_read(h bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s private.share_links%ROWTYPE;
BEGIN
 IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR octet_length(h) IS DISTINCT FROM 32 THEN RETURN NULL; END IF;
 SELECT * INTO s FROM private.share_links WHERE token_hash=h;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(s.owner_id::text,802));
 SELECT * INTO s FROM private.share_links WHERE token_hash=h AND revoked_at IS NULL AND expires_at>clock_timestamp()
 AND projection_version=1 AND projection_policy->'fixture'='true'::jsonb AND jsonb_typeof(projection_policy->'includeTimes')='boolean';
 IF NOT FOUND OR NOT private.fixture_actor_active(s.owner_id,NULL) THEN RETURN NULL; END IF;
 RETURN private.fixture_share_projection(s.revision_id,s.trip_id,(s.projection_policy->>'includeTimes')::boolean);
END $$;
REVOKE ALL ON FUNCTION private.fixture_share_projection(uuid,uuid,boolean),private.fixture_share_summary(private.share_links),private.fixture_share_command(uuid,text,uuid,uuid,text,bytea,bytea,jsonb,uuid,integer),private.fixture_share_read(bytea) FROM PUBLIC,anon,authenticated,travel_planner_api,travel_planner_worker;
GRANT EXECUTE ON FUNCTION private.fixture_share_command(uuid,text,uuid,uuid,text,bytea,bytea,jsonb,uuid,integer),private.fixture_share_read(bytea) TO travel_planner_api;
COMMIT;
