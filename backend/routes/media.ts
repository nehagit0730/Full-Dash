import { Router, Request, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { prisma } from '../../src/lib/prisma';
import { fetchResource, saveResource, saveUploadedImage } from '../../serverDb';
import { 
  uploadToCloudinary, 
  deleteFromCloudinary, 
  isCloudinaryConfigured,
  ensureCloudinaryConfigured,
  buildOptimizedCloudinaryUrl
} from '../services/cloudinary';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB
});

/**
 * Check where a media file (URL or ID) is referenced across the storefront
 */
export async function checkMediaReferences(fileUrl: string): Promise<string[]> {
  const references: string[] = [];
  if (!fileUrl) return references;

  try {
    // 1. Check Products
    const products = await prisma.product.findMany({
      where: {
        OR: [
          { image: { equals: fileUrl } },
          { media: { has: fileUrl } }
        ]
      },
      select: { title: true }
    });
    products.forEach(p => references.push(`Product: ${p.title}`));

    // 2. Check Collections
    const collections = await prisma.collection.findMany({
      where: {
        OR: [
          { image: { equals: fileUrl } },
          { ogImage: { equals: fileUrl } }
        ]
      },
      select: { title: true }
    });
    collections.forEach(c => references.push(`Collection: ${c.title}`));

    // 3. Check Custom Pages
    const pages = await prisma.customPage.findMany({
      select: { title: true, sections: true }
    });
    pages.forEach(p => {
      const secStr = JSON.stringify(p.sections || '');
      if (secStr.includes(fileUrl)) {
        references.push(`Page: ${p.title}`);
      }
    });

    // 4. Check Blog Posts
    const blogs = await prisma.blogPost.findMany({
      where: { image: { equals: fileUrl } },
      select: { title: true }
    });
    blogs.forEach(b => references.push(`Blog: ${b.title}`));

    // 5. Check Layout Settings
    const layout = await prisma.layoutSetting.findFirst({
      where: { id: 'layout_settings' }
    });
    if (layout) {
      if (layout.headerLogoImage === fileUrl || layout.footerLogoImage === fileUrl) {
        references.push(`Header/Footer Settings`);
      }
      const menuStr = JSON.stringify(layout.menuItems || '');
      if (menuStr.includes(fileUrl)) {
        references.push(`Navigation Settings`);
      }
    }
  } catch (err) {
    console.error('[ReferenceCheck] Error checking references:', err);
  }

  return references;
}

// GET /api/media - List all media assets
router.get('/', async (req: Request, res: Response) => {
  try {
    const files = await prisma.fileEntry.findMany({
      orderBy: { createdAt: 'desc' }
    });
    res.json(files);
  } catch (err: any) {
    console.warn('[Media API] GET error, falling back to StoreResource:', err?.message || err);
    try {
      const fallbackFiles = await fetchResource('files');
      res.json(fallbackFiles);
    } catch (fErr: any) {
      res.status(500).json({ error: fErr.message || 'Failed to list media files' });
    }
  }
});

// GET /api/media/check-references - Check usage of media file
router.post('/check-references', async (req: Request, res: Response) => {
  try {
    const { url } = req.body;
    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }
    const references = await checkMediaReferences(url);
    res.json({ inUse: references.length > 0, references });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Error checking media references' });
  }
});

// ── Direct (browser → Cloudinary) uploads ──────────────────────────────────
// Serverless hosts cap request bodies (Vercel: ~4.5 MB), so large files cannot
// pass through this server. Instead the browser asks for a signature here
// (a tiny request), sends the file straight to Cloudinary, then registers the
// result below so it appears in the file library. The API secret never leaves
// the server.

// POST /api/media/sign-upload  { folder?, resourceType? }
router.post('/sign-upload', async (req: Request, res: Response) => {
  try {
    if (!(await ensureCloudinaryConfigured())) {
      return res.status(400).json({
        error: 'Large uploads need Cloudinary. Add the cloud name, API key and API secret in Admin → Settings → Integrations → Cloudinary.',
        code: 'CLOUDINARY_NOT_CONFIGURED'
      });
    }
    const folder = String(req.body?.folder || 'storefront_media').replace(/[^a-zA-Z0-9_\-/]/g, '') || 'storefront_media';
    const rt = String(req.body?.resourceType || 'auto');
    const resourceType = ['image', 'video', 'raw', 'auto'].includes(rt) ? rt : 'auto';
    const timestamp = Math.round(Date.now() / 1000);
    // Every parameter sent to Cloudinary except file, api_key, resource_type
    // and cloud_name must be part of the signature.
    const params = { folder, timestamp, unique_filename: 'true', use_filename: 'true' };
    const { getCloudinaryClient } = await import('../services/cloudinary');
    const client = getCloudinaryClient();
    const signature = client.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET as string);
    res.json({
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      apiKey: process.env.CLOUDINARY_API_KEY,
      resourceType,
      signature,
      ...params
    });
  } catch (err: any) {
    console.error('[Media API] sign-upload failed:', err?.message || err);
    res.status(500).json({ error: err?.message || 'Could not prepare the upload.' });
  }
});

// POST /api/media/register  { public_id, secure_url, resource_type, format, bytes, width, height, folder, fileName, mimeType }
router.post('/register', async (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const url = String(b.secure_url || b.url || '');
    if (!/^https:\/\/res\.cloudinary\.com\//.test(url)) {
      return res.status(400).json({ error: 'Only Cloudinary uploads can be registered.' });
    }
    const bytes = Number(b.bytes) || 0;
    const displaySize = bytes > 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
    const fileName = String(b.fileName || b.original_filename || b.public_id || 'Uploaded Asset');
    const resourceType = String(b.resource_type || 'image');
    const mimeType = String(b.mimeType || (resourceType === 'video' ? 'video/mp4' : 'image/png'));
    const entry: any = {
      id: `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      publicId: b.public_id ? String(b.public_id) : undefined,
      url,
      secureUrl: url,
      resourceType,
      format: b.format ? String(b.format) : undefined,
      width: Number(b.width) || null,
      height: Number(b.height) || null,
      fileSize: displaySize,
      size: displaySize,
      folder: b.folder ? String(b.folder) : 'storefront_media',
      originalFilename: fileName,
      fileName,
      altText: fileName.split('.')[0] || 'Uploaded Media Asset',
      dateAdded: new Date().toISOString().split('T')[0],
      references: 'Direct Upload',
      mimeType
    };
    let saved = entry;
    try {
      saved = await prisma.fileEntry.create({ data: entry });
    } catch (dbErr: any) {
      console.warn('[Media API] register: FileEntry table write failed, keeping store copy only:', dbErr?.message);
    }
    try {
      const currentFiles = await fetchResource('files');
      const currentArr = Array.isArray(currentFiles) ? currentFiles : [];
      await saveResource('files', [saved, ...currentArr.filter((f: any) => f && f.url !== saved.url)]);
    } catch (sErr) {
      console.warn('[Media API] register: store sync error:', sErr);
    }
    res.json({ success: true, file: saved, url: saved.url, id: saved.id, publicId: saved.publicId });
  } catch (err: any) {
    console.error('[Media API] register failed:', err?.message || err);
    res.status(500).json({ error: err?.message || 'Could not record the uploaded file.' });
  }
});

// POST /api/media/upload - Single or multiple file upload to Cloudinary
router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
  try {
    let fileBuffer: Buffer | null = null;
    let fileName = 'Uploaded Asset';
    let mimeType = 'image/png';
    let folder = (req.body.folder as string) || 'storefront_media';

    if (req.file) {
      fileBuffer = req.file.buffer;
      fileName = req.file.originalname || 'Uploaded Asset';
      mimeType = req.file.mimetype || 'image/png';
    } else if (req.body.data) {
      const dataStr = req.body.data as string;
      fileName = (req.body.filename as string) || (req.body.fileName as string) || 'Uploaded Asset';
      if (dataStr.startsWith('data:')) {
        const matches = dataStr.match(/^data:([^;]+);base64,(.+)$/);
        if (matches && matches.length === 3) {
          mimeType = matches[1];
          fileBuffer = Buffer.from(matches[2], 'base64');
        }
      } else {
        fileBuffer = Buffer.from(dataStr.replace(/^data:[^;]+;base64,/, ''), 'base64');
      }
    }

    if (!fileBuffer) {
      return res.status(400).json({ error: 'No file data or buffer was provided' });
    }

    // Attempt to hydrate Cloudinary environment variables from request body or stored layout settings
    const passedCloudName = req.body?.cloudName || req.body?.cloudinaryCloudName || req.body?.CLOUDINARY_CLOUD_NAME;
    const passedApiKey = req.body?.apiKey || req.body?.cloudinaryApiKey || req.body?.CLOUDINARY_API_KEY;
    const passedApiSecret = req.body?.apiSecret || req.body?.cloudinaryApiSecret || req.body?.CLOUDINARY_API_SECRET;

    if (passedCloudName) process.env.CLOUDINARY_CLOUD_NAME = String(passedCloudName).trim();
    if (passedApiKey) process.env.CLOUDINARY_API_KEY = String(passedApiKey).trim();
    if (passedApiSecret) process.env.CLOUDINARY_API_SECRET = String(passedApiSecret).trim();

    if (!passedCloudName || !passedApiKey || !passedApiSecret) {
      await ensureCloudinaryConfigured();
    }

    const isVideo = mimeType.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogg|avi|mkv)$/i.test(fileName);
    const resourceType = isVideo ? 'video' : 'auto';

    if (isCloudinaryConfigured()) {
      try {
        const uploadResult = await uploadToCloudinary(fileBuffer, {
          folder,
          originalFilename: fileName,
          resourceType
        });

        const fileId = `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const displaySize = uploadResult.fileSize > 1024 * 1024
          ? `${(uploadResult.fileSize / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.round(uploadResult.fileSize / 1024)} KB`;

        let savedEntry: any = null;
        const entryResourceType = uploadResult.resourceType || (isVideo ? 'video' : 'image');
        const entryMimeType = mimeType || (isVideo ? 'video/mp4' : 'image/png');

        try {
          savedEntry = await prisma.fileEntry.create({
            data: {
              id: fileId,
              publicId: uploadResult.publicId,
              url: uploadResult.secureUrl || uploadResult.url,
              secureUrl: uploadResult.secureUrl,
              resourceType: entryResourceType,
              format: uploadResult.format,
              width: uploadResult.width || null,
              height: uploadResult.height || null,
              fileSize: displaySize,
              size: displaySize,
              folder: uploadResult.folder,
              originalFilename: fileName,
              fileName: fileName,
              altText: fileName.split('.')[0] || 'Uploaded Media Asset',
              dateAdded: new Date().toISOString().split('T')[0],
              references: 'Direct Upload',
              mimeType: entryMimeType
            }
          });
        } catch (dbErr) {
          savedEntry = {
            id: fileId,
            publicId: uploadResult.publicId,
            url: uploadResult.secureUrl || uploadResult.url,
            secureUrl: uploadResult.secureUrl,
            fileName: fileName,
            altText: fileName.split('.')[0] || 'Uploaded Media Asset',
            dateAdded: new Date().toISOString().split('T')[0],
            mimeType: entryMimeType,
            resourceType: entryResourceType,
            size: displaySize,
            fileSize: displaySize,
            references: 'Direct Upload'
          };
        }

        // Always sync with fallback StoreResource so files list is guaranteed persisted
        try {
          const currentFiles = await fetchResource('files');
          const currentArr = Array.isArray(currentFiles) ? currentFiles : [];
          const updatedFiles = [savedEntry, ...currentArr.filter((f: any) => f && f.url !== savedEntry.url)];
          await saveResource('files', updatedFiles);
        } catch (sErr) {
          console.warn('[Media API] Fallback store sync error:', sErr);
        }

        return res.json({
          success: true,
          file: savedEntry,
          url: savedEntry.url,
          publicId: savedEntry.publicId,
          id: savedEntry.id
        });
      } catch (cErr: any) {
        console.warn('[Media API] Cloudinary upload failed, falling back to local disk:', cErr?.message || cErr);
      }
    }

    // Fallback: Local storage & Database buffer asset
    const fileId = `file-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    const base64Str = fileBuffer.toString('base64');
    let ext = 'png';
    if (fileName && fileName.includes('.')) {
      ext = fileName.split('.').pop()?.toLowerCase() || 'png';
    } else if (mimeType.includes('jpeg') || mimeType.includes('jpg')) {
      ext = 'jpg';
    } else if (mimeType.includes('mp4')) {
      ext = 'mp4';
    }

    const filenameOnDisk = `${fileId}.${ext}`;
    const uploadsDir = path.join(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      try {
        fs.mkdirSync(uploadsDir, { recursive: true });
      } catch (mErr) {}
    }
    const diskPath = path.join(uploadsDir, filenameOnDisk);
    try {
      fs.writeFileSync(diskPath, fileBuffer);
    } catch (fsErr) {}

    await saveUploadedImage(fileId, base64Str, mimeType);
    const fileUrl = `/api/uploads/${filenameOnDisk}`;
    const calculatedSize = fileBuffer.length > 1024 * 1024
      ? `${(fileBuffer.length / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.round(fileBuffer.length / 1024)} KB`;

    let fileRecord: any = {
      id: fileId,
      fileName,
      url: fileUrl,
      altText: fileName.split('.')[0] || 'Uploaded Media Asset',
      mimeType: mimeType || (isVideo ? 'video/mp4' : 'image/png'),
      resourceType: isVideo ? 'video' : 'image',
      size: calculatedSize,
      fileSize: calculatedSize,
      references: 'Direct Upload',
      dateAdded: new Date().toISOString().split('T')[0]
    };

    try {
      fileRecord = await prisma.fileEntry.create({
        data: fileRecord
      });
    } catch (fErr) {}

    try {
      const currentFiles = await fetchResource('files');
      const currentArr = Array.isArray(currentFiles) ? currentFiles : [];
      const updatedFiles = [fileRecord, ...currentArr.filter((f: any) => f && f.url !== fileRecord.url)];
      await saveResource('files', updatedFiles);
    } catch (sErr) {}

    res.json({
      success: true,
      file: fileRecord,
      url: fileUrl,
      id: fileId,
      fileName,
      mimeType: fileRecord.mimeType
    });
  } catch (err: any) {
    console.error('[Media API] Upload error:', err);
    res.status(500).json({ error: err.message || 'Failed to upload media asset' });
  }
});

// PATCH /api/media/:id - Rename / update metadata
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { fileName, altText, folder } = req.body;

    const existing = await prisma.fileEntry.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Media file not found' });
    }

    const updated = await prisma.fileEntry.update({
      where: { id },
      data: {
        fileName: fileName ?? existing.fileName,
        altText: altText ?? existing.altText,
        folder: folder ?? existing.folder
      }
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update media file metadata' });
  }
});

// DELETE /api/media/:id - Delete media from Cloudinary and PostgreSQL
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const force = req.query.force === 'true';

    const existing = await prisma.fileEntry.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Media file not found' });
    }

    // Check references unless forced
    if (!force) {
      const refs = await checkMediaReferences(existing.url);
      if (refs.length > 0) {
        return res.status(409).json({
          error: 'File is currently referenced in your store.',
          references: refs,
          canForce: true
        });
      }
    }

    // Delete from Cloudinary CDN if publicId exists
    if (existing.publicId) {
      const resType = existing.resourceType || 'image';
      await deleteFromCloudinary(existing.publicId, resType);
    }

    // Delete from Neon PostgreSQL
    await prisma.fileEntry.delete({ where: { id } });

    res.json({ success: true, deletedId: id });
  } catch (err: any) {
    console.error('[Media API] Delete error:', err);
    res.status(500).json({ error: err.message || 'Failed to delete media asset' });
  }
});

export default router;
