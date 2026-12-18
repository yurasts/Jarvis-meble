import { useCallback, useEffect, useRef, useState } from 'react';
import pro100LibraryRepository from '../data/pro100LibraryRepository';
import { downloadBlob } from '../utils/downloadBlob';
import {
  pro100MetadataFromForm,
  validatePro100Attachments,
  validatePro100File,
  validatePro100Form,
} from '../utils/pro100Library';

const LOAD_ERROR = 'Nie udało się załadować biblioteki PRO100. Spróbuj ponownie.';

const operationErrorMessage = (error) => {
  switch (error?.stage) {
    case 'create-upload': return 'Nie udało się wysłać pliku. Spróbuj ponownie.';
    case 'create-save': return 'Nie udało się zapisać szafki w bibliotece.';
    case 'metadata-save': return 'Nie udało się zapisać zmian.';
    case 'replace-upload': return 'Nie udało się wysłać nowej wersji pliku.';
    case 'replace-save': return 'Nie udało się zapisać nowej wersji pliku.';
    case 'delete':
    case 'delete-attachments-load': return 'Nie udało się usunąć szafki.';
    case 'attachment-upload': return 'Nie udało się wysłać załącznika. Spróbuj ponownie.';
    case 'attachment-save': return 'Nie udało się zapisać załącznika w bibliotece.';
    case 'attachment-delete': return 'Nie udało się usunąć załącznika.';
    case 'download': return 'Nie udało się pobrać pliku.';
    default: return 'Nie udało się wykonać operacji. Spróbuj ponownie.';
  }
};

const usePro100Library = ({ repository = pro100LibraryRepository } = {}) => {
  const [categories, setCategories] = useState([]);
  const [files, setFiles] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const loadRequestRef = useRef(0);

  const runMutation = useCallback(async (operation, onSuccess) => {
    setActionBusy(true);
    setActionError('');
    try {
      const result = await operation();
      onSuccess(result);
      return true;
    } catch (error) {
      console.error(error);
      setActionError(operationErrorMessage(error));
      return false;
    } finally {
      setActionBusy(false);
    }
  }, []);

  const applyLoadResult = useCallback((result) => {
    setCategories(result.categories || []);
    setFiles(result.files || []);
    setAttachments(result.attachments || []);
  }, []);

  useEffect(() => {
    let active = true;
    const requestId = ++loadRequestRef.current;
    repository.load()
      .then(result => {
        if (!active || loadRequestRef.current !== requestId) return;
        applyLoadResult(result);
        setLoading(false);
      })
      .catch(error => {
        console.error(error);
        if (!active || loadRequestRef.current !== requestId) return;
        setLoadError(LOAD_ERROR);
        setLoading(false);
      });
    return () => { active = false; };
  }, [applyLoadResult, repository]);

  const reload = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const result = await repository.load();
      if (loadRequestRef.current !== requestId) return false;
      applyLoadResult(result);
      setLoading(false);
      return true;
    } catch (error) {
      console.error(error);
      if (loadRequestRef.current === requestId) {
        setLoadError(LOAD_ERROR);
        setLoading(false);
      }
      return false;
    }
  }, [applyLoadResult, repository]);

  const saveFile = useCallback(async ({ mode, form, selectedFile, editingFile }) => {
    const formError = validatePro100Form(form);
    if (formError) {
      setActionError(formError);
      return false;
    }
    if (mode === 'create') {
      const fileError = validatePro100File(selectedFile);
      if (fileError) {
        setActionError(fileError);
        return false;
      }
    }

    const metadata = pro100MetadataFromForm(form);
    return runMutation(
      () => mode === 'create'
        ? repository.create({ file: selectedFile, metadata })
        : repository.updateMetadata(editingFile.id, metadata),
      savedFile => {
        if (mode === 'create') {
          setFiles(current => [savedFile, ...current]);
          setNotice('Szafka została dodana do biblioteki.');
        } else {
          setFiles(current => current.map(file => file.id === savedFile.id ? savedFile : file));
          setNotice('Opis szafki został zaktualizowany.');
        }
      },
    );
  }, [repository, runMutation]);

  const replaceFile = useCallback(async (currentFile, nextFile) => {
    const validation = validatePro100File(nextFile);
    if (validation) {
      setActionError(validation);
      return false;
    }
    return runMutation(
      () => repository.replace(currentFile, nextFile),
      savedFile => {
        setFiles(current => current.map(file => file.id === savedFile.id ? savedFile : file));
        setNotice('Plik został zastąpiony nową wersją.');
      },
    );
  }, [repository, runMutation]);

  const deleteFile = useCallback(async (file) => {
    return runMutation(
      () => repository.remove(file),
      () => {
        setFiles(current => current.filter(item => item.id !== file.id));
        setAttachments(current => current.filter(item => item.library_file_id !== file.id));
        setNotice('Szafka została usunięta z biblioteki.');
      },
    );
  }, [repository, runMutation]);

  const addAttachments = useCallback(async (file, selectedFiles) => {
    const validation = validatePro100Attachments(selectedFiles);
    if (validation) {
      setActionError(validation);
      return false;
    }
    return runMutation(
      () => repository.createAttachments(file.id, selectedFiles),
      created => {
        setAttachments(current => [...current, ...created]);
        setNotice(created.length === 1
          ? 'Załącznik został dodany.'
          : `Dodano załączniki: ${created.length}.`);
      },
    );
  }, [repository, runMutation]);

  const deleteAttachment = useCallback(async (attachment) => {
    return runMutation(
      () => repository.removeAttachment(attachment),
      () => {
        setAttachments(current => current.filter(item => item.id !== attachment.id));
        setNotice('Załącznik został usunięty.');
      },
    );
  }, [repository, runMutation]);

  const downloadStoredFile = useCallback(async (storagePath, filename) => {
    setNotice('');
    setActionError('');
    try {
      const blob = await repository.download(storagePath);
      downloadBlob(blob, filename);
      return true;
    } catch (error) {
      console.error(error);
      setActionError(operationErrorMessage(error));
      return false;
    }
  }, [repository]);

  const downloadFile = useCallback(
    (file) => downloadStoredFile(file.storage_path, file.original_filename || 'szafka.sto'),
    [downloadStoredFile],
  );

  const downloadAttachment = useCallback(
    (attachment) => downloadStoredFile(
      attachment.storage_path,
      attachment.original_filename || 'zalacznik',
    ),
    [downloadStoredFile],
  );

  const loadAttachmentBlob = useCallback(async (attachment) => {
    try {
      return await repository.download(attachment.storage_path);
    } catch (error) {
      console.error(error);
      return null;
    }
  }, [repository]);

  return {
    categories,
    files,
    attachments,
    loading,
    loadError,
    actionBusy,
    actionError,
    notice,
    reload,
    saveFile,
    replaceFile,
    deleteFile,
    downloadFile,
    addAttachments,
    deleteAttachment,
    downloadAttachment,
    loadAttachmentBlob,
    clearActionError: () => setActionError(''),
  };
};

export default usePro100Library;
