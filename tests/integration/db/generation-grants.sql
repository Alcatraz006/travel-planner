DO $$ BEGIN
 IF has_function_privilege('anon','private.admit_fixture_generation(uuid,uuid,text,bytea,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','private.read_fixture_generation(uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('travel_planner_worker','private.admit_fixture_generation(uuid,uuid,text,bytea,jsonb)','EXECUTE')
 OR has_function_privilege('travel_planner_api','private.finish_fixture_generation(uuid,bigint,jsonb,text)','EXECUTE')
 OR has_table_privilege('travel_planner_api','private.generation_jobs','SELECT')
 OR has_table_privilege('travel_planner_worker','private.generation_jobs','UPDATE')
 OR NOT has_function_privilege('travel_planner_api','private.admit_fixture_generation(uuid,uuid,text,bytea,jsonb)','EXECUTE')
 OR NOT has_function_privilege('travel_planner_worker','private.finish_fixture_generation(uuid,bigint,jsonb,text)','EXECUTE')
 THEN RAISE EXCEPTION 'fixture role isolation failed'; END IF;
END $$;
