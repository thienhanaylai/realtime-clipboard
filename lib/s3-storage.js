import fs from 'node:fs';
import path from 'node:path';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json',
  '.csv': 'text/csv; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.zip': 'application/zip',
};

export function contentTypeFor(fileName) {
  return MIME_TYPES[path.extname(String(fileName || '')).toLowerCase()] || 'application/octet-stream';
}

export function objectHeaders(name) {
  const type = contentTypeFor(name);
  return {
    ContentType: type,
    ContentDisposition: 'attachment',
    CacheControl: 'private, no-store',
  };
}

/**
 * Optional S3 storage for shared files.
 *
 * When S3_BUCKET plus credentials are configured, every uploaded file and file
 * version is mirrored to S3. Downloads are served through short-lived
 * presigned URLs, so the browser talks to S3 directly. Without configuration
 * the app keeps using the local uploads directory only.
 */
export function createS3Storage(config = {}, logger = console) {
  const bucket = config.bucket || '';
  const prefix = config.prefix ? `${config.prefix.replace(/\/+$/, '')}/` : '';
  const enabled = Boolean(bucket && config.accessKeyId && config.secretAccessKey);

  let client = null;
  if (enabled) {
    client = new S3Client({
      region: config.region || 'us-east-1',
      endpoint: config.endpoint || undefined,
      forcePathStyle: Boolean(config.forcePathStyle),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  function fileKey(environment, fileName) {
    return `${prefix}${environment}/files/${fileName}`;
  }

  function versionKey(environment, fileName, versionFileName) {
    return `${prefix}${environment}/versions/${fileName}/${versionFileName}`;
  }

  function versionPrefix(environment, fileName) {
    return `${prefix}${environment}/versions/${fileName}/`;
  }

  async function uploadFile(key, filePath, fileName) {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: fs.createReadStream(filePath),
        ...objectHeaders(fileName || key),
      })
    );
  }

  async function deleteObject(key) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  async function deletePrefix(objectPrefix) {
    let continuationToken;
    do {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: objectPrefix,
          ContinuationToken: continuationToken,
        })
      );
      const objects = (page.Contents || []).map((item) => ({ Key: item.Key }));
      if (objects.length) {
        await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: objects, Quiet: true },
          })
        );
      }
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);
  }

  async function deleteFile(environment, fileName) {
    await Promise.allSettled([
      deleteObject(fileKey(environment, fileName)),
      deletePrefix(versionPrefix(environment, fileName)),
    ]);
  }

  async function exists(key) {
    try {
      await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }

  async function usage() {
    if (!enabled) return null;
    let continuationToken;
    let bytes = 0;
    let objects = 0;
    do {
      const page = await client.send(new ListObjectsV2Command({
        Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken,
      }), { abortSignal: AbortSignal.timeout(10000) });
      for (const item of page.Contents || []) {
        bytes += Number(item.Size || 0);
        objects++;
      }
      if (page.IsTruncated && !page.NextContinuationToken) throw new Error('Incomplete S3 listing');
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);
    return { bytes, objects };
  }

  async function browse(relativePrefix = '', continuationToken) {
    if (!enabled) return null;
    const fullPrefix = prefix + relativePrefix;
    const page = await client.send(new ListObjectsV2Command({
      Bucket: bucket, Prefix: fullPrefix, Delimiter: '/', MaxKeys: 100,
      ContinuationToken: continuationToken || undefined,
    }), { abortSignal: AbortSignal.timeout(10000) });
    return {
      folders: (page.CommonPrefixes || []).map(item => item.Prefix.slice(prefix.length)),
      files: (page.Contents || []).filter(item => item.Key !== fullPrefix).map(item => ({
        name: item.Key.slice(fullPrefix.length), size: item.Size, modified: item.LastModified,
      })),
      next: page.IsTruncated ? page.NextContinuationToken : null,
    };
  }

  async function signedDownloadUrl(key, expiresIn = 600, downloadName = null) {
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ...(downloadName
        ? {
            ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
          }
        : {}),
    });
    return getSignedUrl(client, command, { expiresIn });
  }

  function info() {
    return {
      enabled,
      bucket: enabled ? bucket : null,
      endpoint: enabled ? config.endpoint || null : null,
      prefix: prefix || null,
    };
  }

  return {
    enabled,
    info,
    usage,
    browse,
    fileKey,
    versionKey,
    uploadFile,
    deleteObject,
    deletePrefix,
    deleteFile,
    exists,
    signedDownloadUrl,
    contentTypeFor,
  };
}
