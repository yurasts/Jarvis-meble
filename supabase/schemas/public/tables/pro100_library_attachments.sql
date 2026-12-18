CREATE TABLE "public"."pro100_library_attachments" (
  "id"                uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "library_file_id"   uuid                     NOT NULL,
  "storage_path"      text                     NOT NULL,
  "original_filename" text                     NOT NULL,
  "file_size"         bigint                   NOT NULL,
  "content_type"      text,
  "kind"              text                     NOT NULL DEFAULT 'other'::text,
  "created_at"        timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"        timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "pro100_library_attachments_file_size_check" CHECK (((file_size > 0) AND (file_size <= 26214400))),
  CONSTRAINT "pro100_library_attachments_kind_check" CHECK ((kind = ANY (ARRAY['image'::text, 'pdf'::text, 'pro100'::text, 'document'::text, 'other'::text]))),
  CONSTRAINT "pro100_library_attachments_library_file_id_fkey" FOREIGN KEY (library_file_id) REFERENCES public.pro100_library_files(id) ON DELETE CASCADE,
  CONSTRAINT "pro100_library_attachments_original_filename_check" CHECK (((char_length(TRIM(BOTH FROM original_filename)) >= 1) AND (char_length(TRIM(BOTH FROM original_filename)) <= 255))),
  CONSTRAINT "pro100_library_attachments_pkey" PRIMARY KEY (id),
  CONSTRAINT "pro100_library_attachments_storage_path_key" UNIQUE (storage_path),
  "created_by"        uuid                     NOT NULL DEFAULT auth.uid(),
  CONSTRAINT "pro100_library_attachments_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id)
);

ALTER TABLE "public"."pro100_library_attachments"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX pro100_library_attachments_kind_idx ON public.pro100_library_attachments USING btree (library_file_id, kind);

CREATE INDEX pro100_library_attachments_library_file_id_idx ON public.pro100_library_attachments USING btree (library_file_id, created_at);

CREATE TRIGGER pro100_library_attachments_guard_update
  BEFORE UPDATE ON public.pro100_library_attachments
  FOR EACH ROW
  EXECUTE FUNCTION public.pro100_library_attachments_guard_update();

CREATE POLICY "pro100_library_attachments_delete_authenticated" ON "public"."pro100_library_attachments"
  FOR DELETE
  TO "authenticated"
  USING (true);

CREATE POLICY "pro100_library_attachments_select_authenticated" ON "public"."pro100_library_attachments"
  FOR SELECT
  TO "authenticated"
  USING (true);

CREATE POLICY "pro100_library_attachments_update_authenticated" ON "public"."pro100_library_attachments"
  FOR UPDATE
  TO "authenticated"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."pro100_library_attachments" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."pro100_library_attachments" TO "service_role";

CREATE POLICY "pro100_library_attachments_insert_authenticated" ON "public"."pro100_library_attachments"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((created_by = auth.uid()));

REVOKE ALL ON TABLE "public"."pro100_library_attachments" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."pro100_library_attachments" TO "postgres";

REVOKE ALL ON TABLE "public"."pro100_library_attachments" FROM "anon";
