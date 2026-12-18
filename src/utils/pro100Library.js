export const PRO100_MAX_FILE_SIZE = 100 * 1024 * 1024;
export const PRO100_MAX_ATTACHMENT_SIZE = 25 * 1024 * 1024;
export const PRO100_MAX_DIMENSION_MM = 10000;

export const PRO100_CABINET_TYPES = [
  { value: 'dolna', label: 'Dolna' },
  { value: 'gorna', label: 'Górna' },
  { value: 'wysoka', label: 'Wysoka' },
  { value: 'narozna', label: 'Narożna' },
  { value: 'wiszaca', label: 'Wisząca' },
  { value: 'inna', label: 'Inna' },
];

const CABINET_TYPE_VALUES = new Set(PRO100_CABINET_TYPES.map(type => type.value));

export const EMPTY_PRO100_FORM = {
  title: '',
  clientName: '',
  categoryId: '',
  cabinetType: '',
  widthMm: '',
  heightMm: '',
  depthMm: '',
  description: '',
  tags: '',
};

export const cabinetTypeLabel = (value) => (
  PRO100_CABINET_TYPES.find(type => type.value === value)?.label || ''
);

export const formatCabinetDimensions = (file) => {
  const dimensions = [
    ['Szer.', file?.width_mm],
    ['Wys.', file?.height_mm],
    ['Gł.', file?.depth_mm],
  ]
    .filter(([, value]) => Number.isInteger(Number(value)) && Number(value) > 0)
    .map(([label, value]) => [label, Number(value)]);
  if (!dimensions.length) return '';
  if (dimensions.length === 3) {
    return `${dimensions.map(([, value]) => value).join(' × ')} mm`;
  }
  return dimensions.map(([label, value]) => `${label} ${value} mm`).join(' · ');
};

export const parsePro100Tags = (value) => String(value || '')
  .split(',')
  .map(tag => tag.trim())
  .filter(Boolean)
  .slice(0, 12);

const parseDimension = (value) => {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const parsed = Number(String(value).trim());
  return Number.isInteger(parsed) ? parsed : Number.NaN;
};

const validateDimension = (value, label) => {
  const parsed = parseDimension(value);
  if (parsed === null) return '';
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > PRO100_MAX_DIMENSION_MM) {
    return `${label} musi być liczbą całkowitą od 1 do ${PRO100_MAX_DIMENSION_MM} mm.`;
  }
  return '';
};

export const validatePro100File = (file) => {
  if (!file || !file.name.toLowerCase().endsWith('.sto')) {
    return 'Wybierz plik PRO100 z rozszerzeniem .sto.';
  }
  if (file.size <= 0) return 'Wybrany plik jest pusty.';
  if (file.size > PRO100_MAX_FILE_SIZE) return 'Plik jest większy niż 100 MB.';
  return '';
};

export const PRO100_ATTACHMENT_EXTENSIONS = [
  'jpg', 'jpeg', 'png', 'webp', 'gif',
  'pdf', 'sto', 'txt', 'csv', 'xls', 'xlsx', 'doc', 'docx', 'dwg', 'dxf', 'zip',
];

export const pro100AttachmentKind = (fileOrName) => {
  const name = typeof fileOrName === 'string' ? fileOrName : fileOrName?.name;
  const extension = String(name || '').split('.').pop()?.toLowerCase();
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(extension)) return 'image';
  if (extension === 'pdf') return 'pdf';
  if (extension === 'sto') return 'pro100';
  if (PRO100_ATTACHMENT_EXTENSIONS.includes(extension)) return 'document';
  return 'other';
};

export const validatePro100Attachment = (file) => {
  if (!file?.name) return 'Wybierz załącznik.';
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!PRO100_ATTACHMENT_EXTENSIONS.includes(extension)) {
    return `Nieobsługiwany typ załącznika: ${file.name}.`;
  }
  if (file.size <= 0) return `Załącznik ${file.name} jest pusty.`;
  if (file.size > PRO100_MAX_ATTACHMENT_SIZE) {
    return `Załącznik ${file.name} jest większy niż 25 MB.`;
  }
  return '';
};

export const validatePro100Attachments = (files) => {
  const selected = Array.from(files || []);
  if (!selected.length) return 'Wybierz co najmniej jeden załącznik.';
  for (const file of selected) {
    const error = validatePro100Attachment(file);
    if (error) return error;
  }
  return '';
};

export const validatePro100Form = (form) => {
  if (!form.title.trim()) return 'Podaj nazwę szafki.';
  if (!form.categoryId) return 'Wybierz kategorię.';
  if (form.cabinetType && !CABINET_TYPE_VALUES.has(form.cabinetType)) {
    return 'Wybierz poprawny typ szafki.';
  }
  return validateDimension(form.widthMm, 'Szerokość')
    || validateDimension(form.heightMm, 'Wysokość')
    || validateDimension(form.depthMm, 'Głębokość');
};

export const pro100MetadataFromForm = (form) => ({
  category_id: form.categoryId,
  title: form.title.trim(),
  client_name: form.clientName.trim() || null,
  cabinet_type: form.cabinetType || null,
  width_mm: parseDimension(form.widthMm),
  height_mm: parseDimension(form.heightMm),
  depth_mm: parseDimension(form.depthMm),
  description: form.description.trim() || null,
  tags: parsePro100Tags(form.tags),
});

export const normalizePro100SearchValue = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/ł/g, 'l')
  .replace(/Ł/g, 'L')
  .toLocaleLowerCase('pl-PL');

export const filterAndSortPro100Files = ({
  files,
  categories,
  search,
  activeCategory,
  activeCabinetType = 'all',
  sortOrder,
}) => {
  const categoryById = Object.fromEntries(categories.map(category => [category.id, category]));
  const searchTerms = normalizePro100SearchValue(search).trim().split(/\s+/).filter(Boolean);
  const filtered = files.filter(file => {
    if (activeCabinetType !== 'all' && file.cabinet_type !== activeCabinetType) return false;
    const searchableTags = Array.isArray(file.tags)
      ? file.tags
      : String(file.tags || '').replace(/[{"}]/g, ' ').split(',');
    if (searchTerms.length === 0 && activeCategory !== 'all' && file.category_id !== activeCategory) {
      return false;
    }
    if (searchTerms.length === 0) return true;
    const dimensions = [file.width_mm, file.height_mm, file.depth_mm].filter(Boolean);
    const searchableText = normalizePro100SearchValue([
      file.title,
      file.original_filename,
      file.client_name,
      categoryById[file.category_id]?.name,
      file.cabinet_type,
      cabinetTypeLabel(file.cabinet_type),
      ...dimensions,
      dimensions.join('x'),
      dimensions.join('×'),
      formatCabinetDimensions(file),
      file.description,
      ...(file.attachments || []).map(attachment => attachment.original_filename),
      ...searchableTags,
    ].join(' '));
    return searchTerms.every(term => searchableText.includes(term));
  });

  return [...filtered].sort((first, second) => {
    if (sortOrder === 'oldest') return new Date(first.updated_at) - new Date(second.updated_at);
    if (sortOrder === 'title') return String(first.title).localeCompare(String(second.title), 'pl');
    return new Date(second.updated_at) - new Date(first.updated_at);
  });
};
