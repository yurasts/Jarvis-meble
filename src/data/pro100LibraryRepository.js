import { supabase } from '../supabase';
import { pro100AttachmentKind } from '../utils/pro100Library';
import { createStorageBucket } from './storageBucket';

const BUCKET = 'pro100-library';

export const PRO100_CATEGORY_COLUMNS = ['id', 'slug', 'name', 'sort_order'].join(',');
export const PRO100_FILE_COLUMNS = [
  'id',
  'category_id',
  'title',
  'description',
  'tags',
  'storage_path',
  'original_filename',
  'file_size',
  'content_type',
  'version',
  'updated_at',
  'client_name',
  'cabinet_type',
  'width_mm',
  'height_mm',
  'depth_mm',
].join(',');

export const PRO100_ATTACHMENT_COLUMNS = [
  'id',
  'library_file_id',
  'storage_path',
  'original_filename',
  'file_size',
  'content_type',
  'kind',
  'created_by',
  'created_at',
  'updated_at',
].join(',');

const safeFilename = (name, fallback = 'projekt.sto') => {
  const cleaned = String(name || fallback).normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '');
  return cleaned || fallback;
};

const safeStoFilename = (name) => {
  const cleaned = safeFilename(name);
  return cleaned.toLowerCase().endsWith('.sto') ? cleaned : `${cleaned}.sto`;
};

const randomId = () => (
  globalThis.crypto?.randomUUID?.()
  || `${Date.now()}-${Math.random().toString(16).slice(2)}`
);

const defaultStoragePath = (file) => `${randomId()}/${Date.now()}_${safeStoFilename(file.name)}`;

const defaultAttachmentStoragePath = (libraryFileId, file) => (
  `attachments/${libraryFileId}/${randomId()}_${safeFilename(file.name, 'zalacznik')}`
);

const stagedError = (stage, error) => Object.assign(
  new Error(error?.message || `PRO100 repository operation failed: ${stage}`),
  { stage, cause: error },
);

export const createPro100LibraryRepository = ({
  client = supabase,
  createStoragePath = defaultStoragePath,
  createAttachmentStoragePath = defaultAttachmentStoragePath,
  logger = console,
} = {}) => {
  const storage = createStorageBucket(client, BUCKET, logger);

  const loadAttachments = async () => {
    const result = await client
      .from('pro100_library_attachments')
      .select(PRO100_ATTACHMENT_COLUMNS)
      .order('created_at', { ascending: true });
    if (result.error) throw stagedError('load', result.error);
    return result.data || [];
  };

  return {
    async load() {
      const [categoryResult, fileResult, attachments] = await Promise.all([
        client.from('pro100_library_categories').select(PRO100_CATEGORY_COLUMNS).eq('is_active', true).order('sort_order'),
        client.from('pro100_library_files').select(PRO100_FILE_COLUMNS).order('updated_at', { ascending: false }),
        loadAttachments(),
      ]);
      if (categoryResult.error) throw stagedError('load', categoryResult.error);
      if (fileResult.error) throw stagedError('load', fileResult.error);
      return {
        categories: categoryResult.data || [],
        files: fileResult.data || [],
        attachments,
      };
    },

    async create({ file, metadata }) {
      const storagePath = createStoragePath(file);
      const uploadResult = await storage.upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      });
      if (uploadResult.error) throw stagedError('create-upload', uploadResult.error);

      const saveResult = await client.from('pro100_library_files').insert({
        ...metadata,
        storage_path: storagePath,
        original_filename: file.name,
        file_size: file.size,
        content_type: file.type || 'application/octet-stream',
      }).select(PRO100_FILE_COLUMNS).single();
      if (saveResult.error) {
        await storage.remove(storagePath);
        throw stagedError('create-save', saveResult.error);
      }
      return saveResult.data;
    },

    async updateMetadata(fileId, metadata) {
      const result = await client.from('pro100_library_files')
        .update(metadata)
        .eq('id', fileId)
        .select(PRO100_FILE_COLUMNS)
        .single();
      if (result.error) throw stagedError('metadata-save', result.error);
      return result.data;
    },

    async replace(currentFile, nextFile) {
      const newPath = createStoragePath(nextFile);
      const uploadResult = await storage.upload(newPath, nextFile, {
        contentType: nextFile.type || 'application/octet-stream',
        upsert: false,
      });
      if (uploadResult.error) throw stagedError('replace-upload', uploadResult.error);

      const updateResult = await client.from('pro100_library_files').update({
        storage_path: newPath,
        original_filename: nextFile.name,
        file_size: nextFile.size,
        content_type: nextFile.type || 'application/octet-stream',
        version: (currentFile.version || 1) + 1,
      }).eq('id', currentFile.id).select(PRO100_FILE_COLUMNS).single();
      if (updateResult.error) {
        await storage.remove(newPath);
        throw stagedError('replace-save', updateResult.error);
      }

      await storage.remove(currentFile.storage_path);
      return updateResult.data;
    },

    async createAttachments(libraryFileId, files) {
      const created = [];
      const uploadedPaths = [];
      try {
        for (const file of Array.from(files || [])) {
          const storagePath = createAttachmentStoragePath(libraryFileId, file);
          const uploadResult = await storage.upload(storagePath, file, {
            contentType: file.type || 'application/octet-stream',
            upsert: false,
          });
          if (uploadResult.error) throw stagedError('attachment-upload', uploadResult.error);
          uploadedPaths.push(storagePath);

          const saveResult = await client.from('pro100_library_attachments').insert({
            library_file_id: libraryFileId,
            storage_path: storagePath,
            original_filename: file.name,
            file_size: file.size,
            content_type: file.type || 'application/octet-stream',
            kind: pro100AttachmentKind(file),
          }).select(PRO100_ATTACHMENT_COLUMNS).single();
          if (saveResult.error) throw stagedError('attachment-save', saveResult.error);
          created.push(saveResult.data);
        }
        return created;
      } catch (error) {
        // Best-effort rollback of the whole batch: remove rows inserted in this
        // call first, then every Storage object uploaded in this call.
        if (created.length) {
          const rollback = await client
            .from('pro100_library_attachments')
            .delete()
            .in('id', created.map(attachment => attachment.id));
          if (rollback.error) logger.error(rollback.error);
        }
        if (uploadedPaths.length) await storage.removeMany(uploadedPaths);
        throw error;
      }
    },

    async removeAttachment(attachment) {
      const deleteResult = await client
        .from('pro100_library_attachments')
        .delete()
        .eq('id', attachment.id);
      if (deleteResult.error) throw stagedError('attachment-delete', deleteResult.error);
      await storage.remove(attachment.storage_path);
    },

    async remove(file) {
      const attachmentResult = await client
        .from('pro100_library_attachments')
        .select(PRO100_ATTACHMENT_COLUMNS)
        .eq('library_file_id', file.id);
      if (attachmentResult.error) {
        throw stagedError('delete-attachments-load', attachmentResult.error);
      }
      const attachmentPaths = (attachmentResult.data || [])
        .map(attachment => attachment.storage_path)
        .filter(Boolean);

      const deleteResult = await client.from('pro100_library_files').delete().eq('id', file.id);
      if (deleteResult.error) throw stagedError('delete', deleteResult.error);
      await storage.removeMany([file.storage_path, ...attachmentPaths]);
    },

    async download(path) {
      const result = await storage.download(path);
      if (result.error) throw stagedError('download', result.error);
      return result.data;
    },
  };
};

const pro100LibraryRepository = createPro100LibraryRepository();

export default pro100LibraryRepository;
