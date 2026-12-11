export const LARGE_IMPORT_FILE_BYTES = 1024 * 1024;
export const LARGE_IMPORT_RECORDS = 1000;
export const MAX_IMPORT_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_IMPORT_RECORDS = 20_000;

export function shouldQueueImport(fileSizeBytes: number, recordCount: number) {
  return fileSizeBytes >= LARGE_IMPORT_FILE_BYTES || recordCount > LARGE_IMPORT_RECORDS;
}