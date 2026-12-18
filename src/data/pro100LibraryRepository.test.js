import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PRO100_FILE_COLUMNS,
  createPro100LibraryRepository,
} from './pro100LibraryRepository';

vi.mock('../supabase', () => ({ supabase: {} }));

const createBucket = () => ({
  upload: vi.fn(async () => ({ error: null })),
  remove: vi.fn(async () => ({ error: null })),
  download: vi.fn(),
});

describe('pro100LibraryRepository', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('cleans up a new Storage object when creating the database row fails', async () => {
    const bucket = createBucket();
    const databaseError = new Error('insert failed');
    const single = vi.fn(async () => ({ data: null, error: databaseError }));
    const select = vi.fn(() => ({ single }));
    const insert = vi.fn(() => ({ select }));
    const client = {
      storage: { from: vi.fn(() => bucket) },
      from: vi.fn(() => ({ insert })),
    };
    const repository = createPro100LibraryRepository({
      client,
      createStoragePath: () => 'new/project.sto',
    });
    const file = { name: 'project.sto', size: 10, type: '' };

    await expect(repository.create({ file, metadata: { title: 'Project' } }))
      .rejects.toMatchObject({ stage: 'create-save' });

    expect(bucket.upload).toHaveBeenCalledWith('new/project.sto', file, {
      contentType: 'application/octet-stream',
      upsert: false,
    });
    expect(bucket.remove).toHaveBeenCalledWith(['new/project.sto']);
    expect(select).toHaveBeenCalledWith(PRO100_FILE_COLUMNS);
  });

  it('commits a replacement before removing the previous Storage object', async () => {
    const bucket = createBucket();
    const savedFile = { id: 'file-1', storage_path: 'new/project.sto', version: 3 };
    const single = vi.fn(async () => ({ data: savedFile, error: null }));
    const select = vi.fn(() => ({ single }));
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    const client = {
      storage: { from: vi.fn(() => bucket) },
      from: vi.fn(() => ({ update })),
    };
    const repository = createPro100LibraryRepository({
      client,
      createStoragePath: () => 'new/project.sto',
    });
    const currentFile = { id: 'file-1', storage_path: 'old/project.sto', version: 2 };
    const nextFile = { name: 'project-v3.sto', size: 20, type: 'application/octet-stream' };

    await expect(repository.replace(currentFile, nextFile)).resolves.toEqual(savedFile);

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      storage_path: 'new/project.sto',
      version: 3,
    }));
    expect(bucket.remove).toHaveBeenCalledWith(['old/project.sto']);
  });

  it('does not remove Storage when deleting the database row fails', async () => {
    const bucket = createBucket();
    const eq = vi.fn(async () => ({ error: new Error('denied') }));
    const attachmentEq = vi.fn(async () => ({ data: [], error: null }));
    const client = {
      storage: { from: vi.fn(() => bucket) },
      from: vi.fn((table) => table === 'pro100_library_attachments'
        ? { select: () => ({ eq: attachmentEq }) }
        : { delete: () => ({ eq }) }),
    };
    const repository = createPro100LibraryRepository({ client });

    await expect(repository.remove({ id: 'file-1', storage_path: 'old/project.sto' }))
      .rejects.toMatchObject({ stage: 'delete' });

    expect(bucket.remove).not.toHaveBeenCalled();
  });
  it('creates several attachments with derived kinds', async () => {
    const bucket = createBucket();
    const inserted = [];
    const client = {
      storage: { from: vi.fn(() => bucket) },
      from: vi.fn(() => ({
        insert: vi.fn((row) => {
          inserted.push(row);
          return {
            select: () => ({
              single: vi.fn(async () => ({
                data: { id: `att-${inserted.length}`, ...row },
                error: null,
              })),
            }),
          };
        }),
      })),
    };
    let pathIndex = 0;
    const repository = createPro100LibraryRepository({
      client,
      createAttachmentStoragePath: (_id, file) => `attachments/${++pathIndex}-${file.name}`,
    });
    const files = [
      { name: 'preview.jpg', size: 10, type: 'image/jpeg' },
      { name: 'rysunek.pdf', size: 20, type: 'application/pdf' },
    ];

    await expect(repository.createAttachments('file-1', files)).resolves.toHaveLength(2);
    expect(inserted.map(row => row.kind)).toEqual(['image', 'pdf']);
    expect(bucket.upload).toHaveBeenCalledTimes(2);
  });

  it('rolls back earlier attachments when a later insert fails', async () => {
    const bucket = createBucket();
    let insertCount = 0;
    const deleteIn = vi.fn(async () => ({ error: null }));
    const client = {
      storage: { from: vi.fn(() => bucket) },
      from: vi.fn(() => ({
        insert: vi.fn((row) => {
          insertCount += 1;
          const current = insertCount;
          return {
            select: () => ({
              single: vi.fn(async () => current === 1
                ? { data: { id: 'att-1', ...row }, error: null }
                : { data: null, error: new Error('insert failed') }),
            }),
          };
        }),
        delete: vi.fn(() => ({ in: deleteIn })),
      })),
    };
    let pathIndex = 0;
    const repository = createPro100LibraryRepository({
      client,
      createAttachmentStoragePath: (_id, file) => `attachments/${++pathIndex}-${file.name}`,
    });

    await expect(repository.createAttachments('file-1', [
      { name: 'preview.jpg', size: 10, type: 'image/jpeg' },
      { name: 'rysunek.pdf', size: 20, type: 'application/pdf' },
    ])).rejects.toMatchObject({ stage: 'attachment-save' });

    expect(deleteIn).toHaveBeenCalledWith('id', ['att-1']);
    expect(bucket.remove).toHaveBeenCalledWith([
      'attachments/1-preview.jpg',
      'attachments/2-rysunek.pdf',
    ]);
  });

  it('removes the main file and every attachment object when deleting a card', async () => {
    const bucket = createBucket();
    const attachmentEq = vi.fn(async () => ({
      data: [
        { id: 'att-1', storage_path: 'attachments/preview.jpg' },
        { id: 'att-2', storage_path: 'attachments/rysunek.pdf' },
      ],
      error: null,
    }));
    const deleteEq = vi.fn(async () => ({ error: null }));
    const client = {
      storage: { from: vi.fn(() => bucket) },
      from: vi.fn((table) => table === 'pro100_library_attachments'
        ? { select: () => ({ eq: attachmentEq }) }
        : { delete: () => ({ eq: deleteEq }) }),
    };
    const repository = createPro100LibraryRepository({ client });

    await repository.remove({ id: 'file-1', storage_path: 'old/project.sto' });

    expect(bucket.remove).toHaveBeenCalledWith([
      'old/project.sto',
      'attachments/preview.jpg',
      'attachments/rysunek.pdf',
    ]);
  });

});
