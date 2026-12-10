import assert from 'node:assert';
import { processAvatarUpload, processIconUploadToStorage } from '../utils/iconUpload';
import { storageService } from '../services/storage.service';

async function runTests() {
  console.log('Running processAvatarUpload unit tests...');

  const origUploadFile = storageService.uploadFile.bind(storageService);
  const uploadCalls: Array<{ bucket: string; fileName: string; mimeType: string; size: number }> = [];

  (storageService as any).uploadFile = async (
    bucket: string,
    fileName: string,
    buffer: Buffer,
    mimeType: string
  ) => {
    uploadCalls.push({ bucket, fileName, mimeType, size: buffer.length });
    return {
      fileName,
      fileUrl: `https://cdn.example.test/storage/v1/object/public/${bucket}/${fileName}`,
      fileType: mimeType,
    };
  };

  try {
    // 1. Null / undefined / empty / existing URLs pass through safely
    assert.strictEqual(await processAvatarUpload(undefined), undefined);
    assert.strictEqual(await processAvatarUpload(null), null);
    assert.strictEqual(await processAvatarUpload('   '), null);
    assert.strictEqual(
      await processAvatarUpload('https://cdn.example.test/avatars/doc.png'),
      'https://cdn.example.test/avatars/doc.png'
    );
    assert.strictEqual(
      await processAvatarUpload('/uploads/avatars/doc.jpg'),
      '/uploads/avatars/doc.jpg'
    );
    assert.strictEqual(uploadCalls.length, 0);

    // 2. Valid 1x1 PNG data URI offloads to `avatars` bucket
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const uploadedUrl = await processAvatarUpload(`data:image/png;base64,${tinyPngBase64}`);
    assert.strictEqual(uploadCalls.length, 1);
    assert.strictEqual(uploadCalls[0].bucket, 'avatars');
    assert.strictEqual(uploadCalls[0].mimeType, 'image/png');
    assert.ok(uploadCalls[0].fileName.endsWith('.png'));
    assert.ok(uploadedUrl?.startsWith('https://cdn.example.test/storage/v1/object/public/avatars/'));

    // 3. Disallowed SVG / active HTML / javascript: URIs are rejected
    await assert.rejects(
      () =>
        processAvatarUpload(
          `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}`
        ),
      /Unsupported Avatar format/i
    );

    const pngHeaderFakeSvg = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('<script>alert(1)</script>'),
    ]).toString('base64');
    await assert.rejects(
      () => processAvatarUpload(`data:image/png;base64,${pngHeaderFakeSvg}`),
      /Active SVG\/HTML payloads are rejected/i
    );

    await assert.rejects(
      () => processAvatarUpload('javascript:alert(1)'),
      /Invalid avatar URL scheme/i
    );

    // 4. Uploaded insurance icon PNG data URI uploads to `icons` bucket
    const iconUrl = await processIconUploadToStorage(`data:image/png;base64,${tinyPngBase64}`, {
      prefix: 'insurance',
      bucket: 'icons',
    });
    assert.strictEqual(uploadCalls.length, 2);
    assert.strictEqual(uploadCalls[1].bucket, 'icons');
    assert.strictEqual(uploadCalls[1].mimeType, 'image/png');
    assert.ok(uploadCalls[1].fileName.startsWith('insurance-'));
    assert.ok(iconUrl?.startsWith('https://cdn.example.test/storage/v1/object/public/icons/'));

    console.log('All processAvatarUpload & processIconUploadToStorage unit tests passed.');
  } finally {
    (storageService as any).uploadFile = origUploadFile;
  }
}

runTests().catch((err) => {
  console.error('processAvatarUpload test failed:', err);
  process.exit(1);
});
