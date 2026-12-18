import { describe, expect, it } from 'vitest';
import {
  filterAndSortPro100Files,
  formatCabinetDimensions,
  parsePro100Tags,
  pro100AttachmentKind,
  pro100MetadataFromForm,
  validatePro100Attachments,
  validatePro100File,
  validatePro100Form,
} from './pro100Library';

describe('PRO100 library rules', () => {
  it('validates form fields and STO file constraints', () => {
    expect(validatePro100Form({ title: ' ', categoryId: 'cat' })).toContain('nazwę');
    expect(validatePro100Form({ title: 'Kitchen', categoryId: '' })).toContain('kategorię');
    expect(validatePro100Form({
      title: 'Szafka', categoryId: 'cat', cabinetType: 'unknown',
    })).toContain('typ szafki');
    expect(validatePro100Form({
      title: 'Szafka', categoryId: 'cat', cabinetType: 'dolna', widthMm: '600.5',
    })).toContain('Szerokość');
    expect(validatePro100Form({
      title: 'Szafka', categoryId: 'cat', cabinetType: 'dolna',
      widthMm: '600', heightMm: '720', depthMm: '560',
    })).toBe('');
    expect(validatePro100File({ name: 'plan.pdf', size: 10 })).toContain('.sto');
    expect(validatePro100File({ name: 'plan.sto', size: 0 })).toContain('pusty');
    expect(validatePro100File({ name: 'plan.sto', size: 101 * 1024 * 1024 })).toContain('100 MB');
    expect(validatePro100File({ name: 'plan.STO', size: 128 })).toBe('');
  });

  it('normalizes metadata and limits tags', () => {
    const tags = Array.from({ length: 15 }, (_, index) => ` tag-${index} `).join(',');
    expect(parsePro100Tags(tags)).toHaveLength(12);
    expect(pro100MetadataFromForm({
      title: '  Kuchnia  ',
      clientName: ' ',
      categoryId: 'cat-1',
      cabinetType: 'narozna',
      widthMm: '900',
      heightMm: '',
      depthMm: 560,
      description: '  Opis  ',
      tags: 'biała, narożna',
    })).toEqual({
      category_id: 'cat-1',
      title: 'Kuchnia',
      client_name: null,
      cabinet_type: 'narozna',
      width_mm: 900,
      height_mm: null,
      depth_mm: 560,
      description: 'Opis',
      tags: ['biała', 'narożna'],
    });
  });

  it('searches without Polish diacritics and preserves global search semantics', () => {
    const categories = [
      { id: 'kitchen', name: 'Kuchnie' },
      { id: 'wardrobe', name: 'Szafy' },
    ];
    const files = [
      { id: '1', title: 'Biała kuchnia', category_id: 'kitchen', tags: ['narożna'], updated_at: '2026-02-01' },
      { id: '2', title: 'Dębowa szafa', category_id: 'wardrobe', tags: [], updated_at: '2026-01-01' },
    ];

    const result = filterAndSortPro100Files({
      files,
      categories,
      search: 'biala narozna',
      activeCategory: 'wardrobe',
      sortOrder: 'newest',
    });

    expect(result.map(file => file.id)).toEqual(['1']);
  });

  it('filters by category without search and applies the requested sort', () => {
    const files = [
      { id: '1', title: 'Zeta', category_id: 'cat', updated_at: '2026-02-01' },
      { id: '2', title: 'Alfa', category_id: 'cat', updated_at: '2026-01-01' },
      { id: '3', title: 'Other', category_id: 'other', updated_at: '2026-03-01' },
    ];
    const result = filterAndSortPro100Files({
      files,
      categories: [],
      search: '',
      activeCategory: 'cat',
      sortOrder: 'title',
    });

    expect(result.map(file => file.id)).toEqual(['2', '1']);
  });
  it('validates attachments and derives their kind', () => {
    expect(pro100AttachmentKind('preview.JPG')).toBe('image');
    expect(pro100AttachmentKind('rysunek.pdf')).toBe('pdf');
    expect(pro100AttachmentKind('szafka.sto')).toBe('pro100');
    expect(validatePro100Attachments([
      { name: 'preview.jpg', size: 10 },
      { name: 'rysunek.pdf', size: 20 },
    ])).toBe('');
    expect(validatePro100Attachments([{ name: 'program.exe', size: 10 }]))
      .toContain('Nieobsługiwany');
    expect(validatePro100Attachments([{ name: 'duzy.pdf', size: 26 * 1024 * 1024 }]))
      .toContain('25 MB');
  });

  it('filters by cabinet type and searches type and dimensions', () => {
    const files = [
      {
        id: '1', title: 'Dolna 600', category_id: 'cat', cabinet_type: 'dolna',
        width_mm: 600, height_mm: 720, depth_mm: 560, tags: [], updated_at: '2026-02-01',
      },
      {
        id: '2', title: 'Górna 600', category_id: 'cat', cabinet_type: 'gorna',
        width_mm: 600, height_mm: 720, depth_mm: 320, tags: [], updated_at: '2026-01-01',
      },
    ];
    expect(formatCabinetDimensions(files[0])).toBe('600 × 720 × 560 mm');
    expect(formatCabinetDimensions({ width_mm: 600, depth_mm: 560 })).toBe('Szer. 600 mm · Gł. 560 mm');
    expect(formatCabinetDimensions({})).toBe('');
    expect(filterAndSortPro100Files({
      files, categories: [], search: 'dolna 600x720x560',
      activeCategory: 'all', activeCabinetType: 'all', sortOrder: 'newest',
    }).map(file => file.id)).toEqual(['1']);
    expect(filterAndSortPro100Files({
      files, categories: [], search: '',
      activeCategory: 'all', activeCabinetType: 'gorna', sortOrder: 'newest',
    }).map(file => file.id)).toEqual(['2']);
  });

});
