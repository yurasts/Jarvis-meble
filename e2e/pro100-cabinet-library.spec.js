import { Buffer } from 'node:buffer';
import { expect, test } from '@playwright/test';
import { existingProject, installAuthenticatedSupabaseMock } from './support/supabaseMock';

test.use({ viewport: { width: 390, height: 844 } });

const cabinet = {
  id: 'pro100-file-existing',
  category_id: 'pro100-cat-kitchen',
  title: 'Szafka dolna pod zlew',
  description: 'Korpus z miejscem na syfon',
  tags: ['zlew'],
  storage_path: 'existing/szafka.sto',
  original_filename: 'szafka.sto',
  file_size: 2048,
  content_type: 'application/octet-stream',
  version: 1,
  updated_at: '2026-12-17T10:00:00.000Z',
  client_name: null,
  cabinet_type: 'dolna',
  width_mm: 800,
  height_mm: 720,
  depth_mm: 560,
};

test('mobile Biblioteka shows a cabinet card and manages attachments', async ({ page }) => {
  const state = await installAuthenticatedSupabaseMock(page, [existingProject], {
    pro100Files: [cabinet],
    pro100Attachments: [{
      id: 'pro100-attachment-existing',
      library_file_id: cabinet.id,
      storage_path: 'attachments/existing/rysunek.pdf',
      original_filename: 'rysunek.pdf',
      file_size: 1024,
      content_type: 'application/pdf',
      kind: 'pdf',
      created_by: '00000000-0000-4000-8000-000000000001',
      created_at: '2026-12-17T10:00:00.000Z',
      updated_at: '2026-12-17T10:00:00.000Z',
    }],
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Biblioteka', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Biblioteka PRO100' })).toBeVisible();
  await expect(page.getByText('Szafka dolna pod zlew')).toBeVisible();
  await expect(page.getByText(/Dolna · 800 × 720 × 560 mm/).first()).toBeVisible();

  await page.getByRole('button', { name: /Szafka dolna pod zlew/ }).click();
  await expect(page.getByText('Korpus z miejscem na syfon')).toBeVisible();
  await expect(page.getByText('rysunek.pdf')).toBeVisible();

  await page.getByLabel('Wybierz załączniki').setInputFiles({
    name: 'preview.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('jpeg'),
  });
  await expect(page.getByText('preview.jpg')).toBeVisible();
  expect(state.pro100Attachments).toHaveLength(2);
  expect(state.storageObjects).toHaveLength(1);

  await page.getByLabel('Typ szafki').selectOption('wysoka');
  await expect(page.getByText('Brak szafek dla wybranych filtrów.')).toBeVisible();
  await page.getByLabel('Typ szafki').selectOption('dolna');
  await expect(page.getByText('Szafka dolna pod zlew')).toBeVisible();

  await page.getByRole('button', { name: 'Projekty', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Anna Kowalska', exact: true })).toBeVisible();
});
