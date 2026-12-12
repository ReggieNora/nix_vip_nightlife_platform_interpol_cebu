'use client';

import { createNixSupabaseClient, isNixDemoMode } from './client';

export const INTERPOL_INSTAPAY_RECEIVER = {
  bankName: 'GoTyme Bank',
  accountName: 'ANGELA LINDSAY TAN',
  maskedAccount: '•••••••• 2207',
  displayLine: 'GoTyme Bank • ANGELA LINDSAY TAN (•••••••• 2207)',
  qrImagePath: '/interpol-instapay-qr.jpg',
  qrDownloadFilename: 'Interpol-Cebu-GoTyme-InstaPay-QR.jpg',
} as const;

export const PAYMENT_RECEIPTS_BUCKET = 'payment-receipts';

function fileToCompressedDataUrl(file: File, maxDimension = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read receipt photo.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Empty receipt photo.'));
        return;
      }

      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.8);
          resolve(compressed || rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export interface UploadedReceiptResult {
  url: string;
  storageMode: 'supabase' | 'local_data_url';
}

/**
 * Uploads an external card terminal slip photo to Supabase Storage (`payment-receipts`),
 * gracefully falling back to a compressed JPEG Data URL if offline or bucket is not yet provisioned.
 */
export async function uploadCardReceiptPhoto(
  file: File,
  boothCode: string
): Promise<UploadedReceiptResult> {
  const safeBooth = boothCode
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'booth';
  const ext = file.name?.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const filePath = `interpol-cebu/${safeBooth}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

  if (!isNixDemoMode()) {
    const supabase = createNixSupabaseClient();
    if (supabase) {
      try {
        const { error: uploadError } = await supabase.storage
          .from(PAYMENT_RECEIPTS_BUCKET)
          .upload(filePath, file, {
            cacheControl: '3600',
            contentType: file.type || 'image/jpeg',
            upsert: false,
          });

        if (!uploadError) {
          const { data } = supabase.storage
            .from(PAYMENT_RECEIPTS_BUCKET)
            .getPublicUrl(filePath);
          if (data?.publicUrl) {
            return { url: data.publicUrl, storageMode: 'supabase' };
          }
        }
      } catch {
        // Fallback cleanly to compressed data URL so card closeout is never blocked on poor club Wi-Fi
      }
    }
  }

  const dataUrl = await fileToCompressedDataUrl(file);
  return { url: dataUrl, storageMode: 'local_data_url' };
}
