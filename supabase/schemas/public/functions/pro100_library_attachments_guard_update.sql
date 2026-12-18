CREATE OR REPLACE FUNCTION public.pro100_library_attachments_guard_update()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  new.library_file_id := old.library_file_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "public"."pro100_library_attachments_guard_update"() TO PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."pro100_library_attachments_guard_update"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."pro100_library_attachments_guard_update"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."pro100_library_attachments_guard_update"() TO "postgres";
