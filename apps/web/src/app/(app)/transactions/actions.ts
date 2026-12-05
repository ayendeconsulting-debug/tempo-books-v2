'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import type { TransactionDetail } from '@/types';

/* ── Bulk classify ──────────────────────────────────────────────────────────────── */
export async function bulkClassifyTransactions(data: {
  rawTransactionIds: string[];
  accountId: string;
  taxCodeId?: string;
}) {
  try {
    const result = await api<{ classified: number; skipped: number; errors: string[] }>(
      '/classification/bulk-classify',
      { method: 'POST', body: JSON.stringify(data) },
    );
    revalidatePath('/transactions');
    revalidatePath('/dashboard');
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Tag a transaction as Personal or Business (Freelancer Mode) ──────────────── */
export async function tagTransaction(transactionId: string, isPersonal: boolean) {
  try {
    await api(`/classification/raw/${transactionId}/tag`, {
      method: 'PATCH',
      body: JSON.stringify({ is_personal: isPersonal }),
    });
    revalidatePath('/transactions');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Classify a raw transaction ───────────────────────────────────────────────── */
export async function classifyTransaction(data: {
  rawTransactionId: string;
  accountId: string;
  sourceAccountId: string;
  taxCodeId?: string;
  classificationMethod: string;
}) {
  try {
    const result = await api('/classification/classify', {
      method: 'POST',
      body: JSON.stringify({
        rawTransactionId: data.rawTransactionId,
        accountId: data.accountId,
        sourceAccountId: data.sourceAccountId,
        taxCodeId: data.taxCodeId || undefined,
        classificationMethod: data.classificationMethod,
      }),
    });
    revalidatePath('/transactions');
    revalidatePath('/dashboard');
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Post a classified transaction to the ledger ─────────────────────────────── */
export async function postTransaction(data: {
  classifiedId: string;
  sourceAccountId: string;
}) {
  try {
    const result = await api(`/classification/post/${data.classifiedId}`, {
      method: 'POST',
      body: JSON.stringify({ sourceAccountId: data.sourceAccountId }),
    });
    revalidatePath('/transactions');
    revalidatePath('/dashboard');
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Get AI classification suggestion ────────────────────────────────────────── */
export async function getAiSuggestion(rawTransactionId: string) {
  try {
    const result = await api(`/ai/classify/${rawTransactionId}`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Phase 12: Run auto-classification rules against all pending txs ─────────── */
export async function runBatchRules() {
  try {
    const result = await api<{ total: number; classified: number; skipped: number }>(
      '/classification/rules/run-batch',
      { method: 'POST' },
    );
    revalidatePath('/transactions');
    revalidatePath('/dashboard');
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Phase 13: Explain a transaction via AI (async job) ──────────────────────── */
export async function explainTransaction(rawTransactionId: string) {
  try {
    const result = await api<{ job_id: string }>(
      `/ai/explain/${rawTransactionId}`,
      { method: 'POST' },
    );
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Phase 13: Poll an AI job for status + result ────────────────────────────── */
export async function pollAiJob(jobId: string) {
  try {
    const result = await api<{
      status: 'queued' | 'processing' | 'complete' | 'failed';
      result?: unknown;
    }>(`/ai/jobs/${jobId}`);
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Phase 14: Split a transaction across multiple accounts ──────────────────── */
export async function splitTransaction(
  rawTransactionId: string,
  data: {
    source_account_id: string;
    source_type?: 'business' | 'personal';
    personal_account_label?: string;
    splits: { account_id?: string; amount: number; description?: string; is_personal?: boolean }[];
  },
) {
  try {
    const result = await api(
      `/classification/raw/${rawTransactionId}/split`,
      { method: 'PATCH', body: JSON.stringify(data) },
    );
    revalidatePath('/transactions');
    revalidatePath('/dashboard');
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Phase 14: Get split lines for a posted split transaction ────────────────── */
export async function getSplitLines(rawTransactionId: string) {
  try {
    const result = await api(`/classification/raw/${rawTransactionId}/splits`);
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Phase 14: Mark a transaction as a transfer between two accounts ─────────── */
export async function markAsTransfer(
  rawTransactionId: string,
  data: {
    source_account_id: string;
    destination_account_id: string;
  },
) {
  try {
    const result = await api(
      `/classification/raw/${rawTransactionId}/mark-transfer`,
      { method: 'PATCH', body: JSON.stringify(data) },
    );
    revalidatePath('/transactions');
    revalidatePath('/dashboard');
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Document actions ─────────────────────────────────────────────────────────── */
export async function getDocumentUploadUrl(data: {
  rawTransactionId?: string;
  journalEntryId?: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
}) {
  try {
    const result = await api<{ upload_url: string; s3_key: string; s3_bucket: string }>(
      '/documents/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          raw_transaction_id: data.rawTransactionId,
          journal_entry_id: data.journalEntryId,
          file_name: data.fileName,
          file_type: data.fileType,
          file_size_bytes: data.fileSizeBytes,
        }),
      },
    );
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function saveDocumentRecord(data: {
  rawTransactionId?: string;
  journalEntryId?: string;
  s3Key: string;
  s3Bucket: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
}) {
  try {
    const result = await api('/documents', {
      method: 'POST',
      body: JSON.stringify({
        raw_transaction_id: data.rawTransactionId,
        journal_entry_id: data.journalEntryId,
        s3_key: data.s3Key,
        s3_bucket: data.s3Bucket,
        file_name: data.fileName,
        file_type: data.fileType,
        file_size_bytes: data.fileSizeBytes,
      }),
    });
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getDocumentDownloadUrl(documentId: string) {
  try {
    const result = await api<{ url: string; expires_in: number }>(
      `/documents/${documentId}/url`,
    );
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteDocument(documentId: string) {
  try {
    await api(`/documents/${documentId}`, { method: 'DELETE' });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Unclassify a transaction ──────────────────────────────────────────────────────────────── */
export async function unclassifyTransaction(rawTransactionId: string) {
  try {
    await api(`/classification/raw/${rawTransactionId}/classify`, { method: 'DELETE' });
    revalidatePath('/transactions');
    revalidatePath('/dashboard');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* ── Bulk post classified transactions ─────────────────────────────────────────────────── */
export async function bulkPostTransactions(data: {
  rawTransactionIds: string[];
  sourceAccountId: string;
}) {
  try {
    const result = await api<{ posted: number; skipped: number; errors: string[] }>(
      '/classification/bulk-post',
      { method: 'POST', body: JSON.stringify(data) },
    );
    revalidatePath('/transactions');
    revalidatePath('/dashboard');
    revalidatePath('/freelancer/dashboard');
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function findSimilarTransactions(rawTransactionId: string): Promise<{
  success: boolean;
  data?: {
    similar: Array<{
      id: string;
      transaction_date: string;
      description: string;
      amount: number;
      source_account_name: string;
    }>;
    suggested_account_id: string | null;
    suggested_account_name: string | null;
    suggested_account_code: string | null;
    suggested_source_account_id: string | null;
    keyword: string;
  };
  error?: string;
}> {
  try {
    const result = await api('/classification/similar', {
      method: 'POST',
      body: JSON.stringify({ rawTransactionId }),
    });
    return { success: true, data: result as any };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function createClassificationRule(data: {
  match_type: string;
  match_value: string;
  account_id: string;
  priority?: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    await api('/classification/rules', {
      method: 'POST',
      body: JSON.stringify({ name: `Auto: ${data.match_value}`, match_type: data.match_type, match_value: data.match_value, target_account_id: data.account_id, priority: data.priority ?? 10 }),
    });
    revalidatePath('/transactions');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* -- Phase 29d.1 - Trigger AI receipt extraction ----------------------------------- */
export async function extractReceipt(documentId: string) {
  try {
    const result = await api<{ job_id: string }>(
      `/ai/receipt-extract/${documentId}`,
      { method: 'POST' },
    );
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/* -- Phase 29b.2 - Transaction Detail for slide-over panel ----------------------------------- */
export async function getTransactionDetail(rawTransactionId: string) {
  try {
    const result = await api<TransactionDetail>(
      `/classification/raw/${rawTransactionId}/detail`,
    );
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
