import express from 'express';
import { inspectFile, allowedName, defaults, formats, parsePolicy, scannerStatus, UploadError } from './lib/upload-policy.js';
import multer from 'multer';
import http from 'http';
import { Server as SocketIoServer } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { pipeline } from 'node:stream/promises';
import crypto from 'crypto';
import minimist from 'minimist';
import os from 'os';
import bodyParser from 'body-parser';
import sanitizeFilename from 'sanitize-filename';
import { v4 as uuidv4 } from 'uuid';
import Busboy from 'busboy';
import QRCode from 'qrcode';
import {
  createAuth,
  parseCookies,
  SESSION_COOKIE,
  SHARE_COOKIE,
  VISITS_COOKIE,
  GUEST_COOKIE,
  MFA_COOKIE,
} from './lib/auth.js';
import { createS3Storage } from './lib/s3-storage.js';
import { createTextStore } from './lib/text-store.js';
import { createMailer } from './lib/mailer.js';

// Fix __dirname and __filename in ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

// Optional local configuration. Real environment variables keep precedence.
try {
  process.loadEnvFile?.(path.join(__dirname, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') {
    console.warn('[config] Cannot load .env:', error.message);
  }
}

// Parse command-line arguments
const args = minimist(process.argv.slice(2));
const host = args.a || process.env.HOST || '0.0.0.0';
const port = args.p || process.env.PORT || 8088;

// Allow custom data directory via --datadir parameter or DATA_DIR environment variable
// If not specified, defaults to './data' in the application directory
const dataDir = args.datadir || process.env.DATA_DIR || path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Authentication is on by default. Set AUTH_ENABLED=false to restore the old
// fully-open behaviour (useful for throwaway local instances and legacy tests).
const authEnabled = process.env.AUTH_ENABLED !== 'false';
const registrationEnabled = process.env.ALLOW_REGISTRATION !== 'false';
const mongoUri = process.env.MONGODB_URI || '';
// Docker always runs in production mode. Require an explicit database target
// there so a missing .env cannot silently fall back to local JSON files.
const productionRequiresMongo =
  process.env.NODE_ENV === 'production' &&
  !mongoUri &&
  process.env.ALLOW_JSON_STORAGE !== 'true';

function reportMissingMongo() {
  console.error('[db] MONGODB_URI is required when NODE_ENV=production.');
  console.error('[db] Use MongoDB Atlas, or start the bundled MongoDB with:');
  console.error('[db]   docker compose -f docker-compose.yml -f docker-compose.local.yml up -d');
  console.error('[db] For a throwaway instance only, set ALLOW_JSON_STORAGE=true.');
}

const auth = createAuth({
  dataDir,
  enabled: authEnabled,
  mongo: mongoUri ? { uri: mongoUri, dbName: process.env.MONGODB_DB || 'realtime_clipboard' } : null,
});

// Optional S3 storage for shared files. Only active when a bucket and
// credentials are provided; otherwise uploads stay on the local disk.
function buildS3Storage() {
  return createS3Storage({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION,
    bucket: process.env.S3_BUCKET,
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    prefix: process.env.S3_PREFIX,
  });
}

const s3 = buildS3Storage();
if (s3.enabled) {
  const info = s3.info();
  console.log(`[s3] File storage enabled (bucket: ${info.bucket}${info.endpoint ? `, endpoint: ${info.endpoint}` : ''})`);
}

const mailer = createMailer({
  resendApiKey: process.env.RESEND_API_KEY,
  resendFrom: process.env.RESEND_FROM,
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT || 587,
  secure: process.env.SMTP_SECURE === 'true',
  user: process.env.SMTP_USER,
  pass: process.env.SMTP_PASS,
  from: process.env.SMTP_FROM,
  devLog: process.env.MAIL_DEV_LOG === 'true',
});
const mailInfo = mailer.info();
if (mailInfo.provider === 'resend') {
  console.log(`[mail] Resend enabled (from: ${mailInfo.from})`);
} else if (mailInfo.provider === 'smtp') {
  console.log(`[mail] SMTP enabled (${mailInfo.host}:${mailInfo.port})`);
} else if (mailInfo.devLog) {
  console.log('[mail] Email not configured; MAIL_DEV_LOG prints password reset codes.');
}

const uploadsDir = path.join(dataDir, 'uploads');
const policyFile = path.join(dataDir, 'upload-policy.json');
let policy = fs.existsSync(policyFile) ? parsePolicy(JSON.parse(fs.readFileSync(policyFile, 'utf8'))) : defaults;
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

// Create shared text directory
const sharedTextDir = path.join(dataDir, 'sharedText');
if (!fs.existsSync(sharedTextDir)) {
  fs.mkdirSync(sharedTextDir);
}

// Several named live-editor tabs can live inside one environment.
const textStore = createTextStore({ dataDir, logger: console });

// Create temporary directory for chunked uploads
const tempDir = path.join(dataDir, 'temp');
if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir, { mode: 0o700 });
}

if (process.platform !== 'win32') fs.chmodSync(tempDir, 0o700);

// Clean up any orphaned temp files from previous runs
function cleanupOrphanedTempFiles() {
  try {
    const tempFiles = fs.readdirSync(tempDir);
    let cleanedCount = 0;
    
    tempFiles.forEach(file => {
      const filePath = path.join(tempDir, file);
      try {
        fs.unlinkSync(filePath);
        cleanedCount++;
      } catch (error) {
        console.error(`Error cleaning up temp file ${file}:`, error.message);
      }
    });
    
    if (cleanedCount > 0) {
      console.log(`Cleaned up ${cleanedCount} orphaned temp files from previous run`);
    }
  } catch (error) {
    console.error('Error during temp file cleanup:', error.message);
  }
}

// Clean up orphaned files on startup
cleanupOrphanedTempFiles();

// Store active upload sessions
const uploadSessions = new Map();

const removeAccents = (str) => {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9-]/g, '_');
};

// Helper functions for environment management
const getEnvironmentName = (req) => {
  let routePath = req.path.slice(1); // Remove leading slash
  
  // Handle upload paths - extract environment from /:environment/upload
  if (routePath.endsWith('/upload')) {
    routePath = routePath.slice(0, -7); // Remove '/upload' suffix
  }
  
  // Handle other endpoint paths like /:environment/files, etc.
  const pathParts = routePath.split('/');
  if (pathParts.length > 1) {
    // Take the first part as the environment name
    routePath = pathParts[0];
  }

  // Legacy endpoints live at the root and always belong to the default environment.
  const legacyRootEndpoints = new Set(['', 'upload', 'files', 'paste-image']);
  const envName = legacyRootEndpoints.has(routePath) ? 'default' : sanitizeFilename(routePath) || 'default';
  return auth.normalizeEnvironment(envName);
};

// Helper function to check if file is an image
const isImageFile = (filename) => {
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp', '.ico', '.tiff', '.tif'];
  const ext = path.extname(filename).toLowerCase();
  return imageExtensions.includes(ext);
};

// Helper function to check if file is a text file
const isTextFile = (filename) => {
  const textExtensions = [
    '.txt', '.md', '.json', '.xml', '.csv', '.log', '.yaml', '.yml',
    '.js', '.ts', '.jsx', '.tsx', '.vue', '.svelte',
    '.html', '.htm', '.css', '.scss', '.sass', '.less',
    '.py', '.java', '.cpp', '.c', '.h', '.hpp', '.cs', '.php', '.rb', '.go', '.rs', '.swift', '.kt',
    '.sql', '.sh', '.bat', '.ps1', '.dockerfile', '.gitignore', '.env',
    '.conf', '.config', '.ini', '.properties', '.toml'
  ];
  const ext = path.extname(filename).toLowerCase();
  return textExtensions.includes(ext) || filename.toLowerCase() === 'readme' || filename.toLowerCase() === 'license';
};

// Helper function to check if file is a PDF
const isPDFFile = (filename) => {
  const ext = path.extname(filename).toLowerCase();
  return ext === '.pdf';
};

// Helper function to check if file is a video
const isVideoFile = (filename) => {
  const videoExtensions = ['.mp4', '.webm', '.avi', '.mov', '.mkv', '.flv', '.wmv', '.m4v', '.mpeg', '.mpg', '.3gp', '.ogv'];
  const ext = path.extname(filename).toLowerCase();
  return videoExtensions.includes(ext);
};

const getEnvironmentUploadsDir = (environmentName, createIfNotExists = false) => {
  const envDir = path.join(uploadsDir, environmentName);
  if (createIfNotExists && !fs.existsSync(envDir)) {
    fs.mkdirSync(envDir, { recursive: true });
  }
  return envDir;
};

const getEnvironmentTextFile = (environmentName) => {
  return path.join(sharedTextDir, `${environmentName}.txt`);
};

// Check if environment has any content (files or non-empty text)
const hasEnvironmentContent = (environmentName) => {
  const envDir = getEnvironmentUploadsDir(environmentName, false);
  
  // Check if upload directory exists and has files
  let hasFiles = false;
  if (fs.existsSync(envDir)) {
    try {
      const entries = fs.readdirSync(envDir);
      for (const entry of entries) {
        if (entry === '.versions') {
          continue;
        }

        const entryPath = path.join(envDir, entry);
        try {
          const stats = fs.statSync(entryPath);
          if (stats.isFile()) {
            hasFiles = true;
            break;
          }

          if (stats.isDirectory()) {
            const nestedEntries = fs.readdirSync(entryPath);
            if (nestedEntries.length > 0) {
              hasFiles = true;
              break;
            }
          }
        } catch (statErr) {
          console.error('Error inspecting environment entry:', statErr);
        }
      }
    } catch (err) {
      console.error('Error reading environment directory:', err);
    }
  }
  
  // Check if any live-editor tab has content
  const hasText = textStore.hasText(environmentName);

  return hasFiles || hasText;
};

const cleanupOrphanedVersionFolders = (environmentName) => {
  const envDir = getEnvironmentUploadsDir(environmentName, false);
  const versionsDir = getVersionsDir(environmentName);

  if (!fs.existsSync(versionsDir)) {
    return 0;
  }

  const existingFiles = new Set();

  if (fs.existsSync(envDir)) {
    try {
      const entries = fs.readdirSync(envDir);
      for (const entry of entries) {
        if (entry.startsWith('.')) {
          continue;
        }

        const entryPath = path.join(envDir, entry);
        try {
          const stats = fs.statSync(entryPath);
          if (stats.isFile()) {
            existingFiles.add(entry);
          }
        } catch (error) {
          console.error('Error inspecting environment file during version cleanup:', error);
        }
      }
    } catch (error) {
      console.error('Error reading environment directory during version cleanup:', error);
    }
  }

  let removedCount = 0;

  try {
    const versionFolders = fs.readdirSync(versionsDir);
    for (const folderName of versionFolders) {
      const folderPath = path.join(versionsDir, folderName);

      let shouldRemove = false;
      try {
        const stats = fs.statSync(folderPath);
        if (stats.isDirectory()) {
          const correspondingFilePath = path.join(envDir, folderName);
          shouldRemove = !existingFiles.has(folderName) && !fs.existsSync(correspondingFilePath);
        }
      } catch (error) {
        shouldRemove = true;
      }

      if (shouldRemove) {
        try {
          if (typeof fs.rmSync === 'function') {
            fs.rmSync(folderPath, { recursive: true, force: true });
          } else {
            fs.rmdirSync(folderPath, { recursive: true });
          }
          removedCount++;
        } catch (error) {
          console.error(`Error deleting orphaned version folder ${folderPath}:`, error.message);
        }
      }
    }

    if (fs.existsSync(versionsDir)) {
      const remaining = fs.readdirSync(versionsDir);
      if (remaining.length === 0) {
        fs.rmdirSync(versionsDir);
      }
    }
  } catch (error) {
    console.error('Error during orphaned version cleanup:', error.message);
  }

  if (removedCount > 0) {
    console.log(`Removed ${removedCount} orphaned version folder${removedCount !== 1 ? 's' : ''} for environment ${environmentName}`);
  }

  return removedCount;
};

// Clean up empty environment directories and text files
const cleanupEmptyEnvironment = (environmentName) => {
  cleanupOrphanedVersionFolders(environmentName);

  // Don't clean up the default environment
  if (environmentName === 'default') {
    return;
  }
  
  if (!hasEnvironmentContent(environmentName)) {
    const envDir = getEnvironmentUploadsDir(environmentName, false);
    
    // Remove empty upload directory
    if (fs.existsSync(envDir)) {
      try {
        const files = fs.readdirSync(envDir);
        if (files.length === 0) {
          fs.rmdirSync(envDir);
          console.log(`Cleaned up empty environment directory: ${envDir}`);
        }
      } catch (err) {
        console.error('Error cleaning up environment directory:', err);
      }
    }
    // Live-editor tab metadata is kept so tab names survive an empty workspace.
  }
};

// File versioning system
const getVersionsDir = (environmentName) => {
  return path.join(getEnvironmentUploadsDir(environmentName, false), '.versions');
};

const getFileVersionsDir = (environmentName, originalFileName) => {
  return path.join(getVersionsDir(environmentName), sanitizeFilename(originalFileName));
};

const getFileMetadataPath = (environmentName, originalFileName) => {
  return path.join(getFileVersionsDir(environmentName, originalFileName), 'metadata.json');
};

// File version metadata structure
const createFileMetadata = (originalFileName) => {
  return {
    originalFileName,
    versions: [],
    currentVersion: null
  };
};

const addVersionToMetadata = (metadata, versionInfo) => {
  metadata.versions.push(versionInfo);
  // Sort versions by timestamp (newest first)
  metadata.versions.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  metadata.currentVersion = metadata.versions[0];
  return metadata;
};

const readFileMetadata = (environmentName, originalFileName) => {
  const metadataPath = getFileMetadataPath(environmentName, originalFileName);
  try {
    if (fs.existsSync(metadataPath)) {
      const data = fs.readFileSync(metadataPath, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error reading file metadata:', error);
  }
  return createFileMetadata(originalFileName);
};

const writeFileMetadata = (environmentName, originalFileName, metadata) => {
  const metadataPath = getFileMetadataPath(environmentName, originalFileName);
  const versionsDir = getFileVersionsDir(environmentName, originalFileName);
  
  try {
    if (!fs.existsSync(versionsDir)) {
      fs.mkdirSync(versionsDir, { recursive: true });
    }
    fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2));
  } catch (error) {
    console.error('Error writing file metadata:', error);
    throw error;
  }
};

function uploadFailure(res, error) {
  if (error instanceof UploadError) return res.status(error.status).json({ error: error.message });
  return res.status(500).json({ error: 'Máy chủ không thể lưu tệp. Vui lòng thử lại sau.' });
}

const createNewVersion = async (req, environmentName, originalFileName, fileSize, sourceFilePath) => {
  try {
    validateUpload(req, originalFileName, fileSize);
    await inspectFile(sourceFilePath, originalFileName, uploadMB(req) * 1024 * 1024, policy.scanEnabled);
    validateUpload(req, originalFileName, fileSize);
  } catch (error) {
    await fs.promises.rm(sourceFilePath, { force: true }).catch(() => {});
    throw error;
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const versionId = `${timestamp}-${uuidv4().substring(0, 8)}`;
  const ext = path.extname(originalFileName);
  const versionFileName = `${versionId}${ext}`;
  
  const versionsDir = getFileVersionsDir(environmentName, originalFileName);
  const versionFilePath = path.join(versionsDir, versionFileName);
  const currentFilePath = path.join(getEnvironmentUploadsDir(environmentName, true), originalFileName);
  
  // Ensure versions directory exists
  if (!fs.existsSync(versionsDir)) {
    fs.mkdirSync(versionsDir, { recursive: true });
  }
  
  // Read existing metadata
  let metadata = readFileMetadata(environmentName, originalFileName);
  
  // If a current version exists, move it to versions directory
  if (metadata.currentVersion && fs.existsSync(currentFilePath)) {
    const oldVersionFileName = `${metadata.currentVersion.versionId}${ext}`;
    const oldVersionPath = path.join(versionsDir, oldVersionFileName);
    
    if (!fs.existsSync(oldVersionPath)) {
      fs.copyFileSync(currentFilePath, oldVersionPath);
    }
    if (s3.enabled) {
      inspectFile(oldVersionPath, originalFileName, undefined, policy.scanEnabled)
        .then(() => s3.uploadFile(s3.versionKey(environmentName, originalFileName, oldVersionFileName), oldVersionPath, originalFileName))
        .catch((error) => console.error('[s3] Cannot mirror old version:', error.message));
    }
  }
  
  // Copy new file to current position
  fs.copyFileSync(sourceFilePath, currentFilePath);
  
  // Create version info
  const versionInfo = {
    versionId,
    fileName: versionFileName,
    uploadedAt: new Date().toISOString(),
    fileSize,
    isImageFile: isImageFile(originalFileName),
    isTextFile: isTextFile(originalFileName),
    isPDFFile: isPDFFile(originalFileName),
    isVideoFile: isVideoFile(originalFileName)
  };
  
  // Update metadata
  metadata = addVersionToMetadata(metadata, versionInfo);
  writeFileMetadata(environmentName, originalFileName, metadata);
  if (s3.enabled) {
    await s3.uploadFile(s3.fileKey(environmentName, originalFileName), sourceFilePath, originalFileName)
      .catch((error) => console.error('[s3] Cannot mirror file:', error.message));
  }
  
  return { versionInfo, metadata, finalPath: currentFilePath };
};

const getLatestVersion = (environmentName, originalFileName) => {
  const metadata = readFileMetadata(environmentName, originalFileName);
  return metadata.currentVersion;
};

const getFileVersionPath = (environmentName, originalFileName, versionId) => {
  const metadata = readFileMetadata(environmentName, originalFileName);
  const version = metadata.versions.find(v => v.versionId === versionId);
  
  if (!version) {
    return null;
  }
  
  // If it's the current version, return the main file path
  if (version.versionId === metadata.currentVersion?.versionId) {
    return path.join(getEnvironmentUploadsDir(environmentName, false), originalFileName);
  }
  
  // Otherwise, return the versioned file path
  const versionsDir = getFileVersionsDir(environmentName, originalFileName);
  return path.join(versionsDir, version.fileName);
};

const deleteFileVersion = (environmentName, originalFileName, versionId) => {
  const metadata = readFileMetadata(environmentName, originalFileName);
  const versionIndex = metadata.versions.findIndex(v => v.versionId === versionId);
  
  if (versionIndex === -1) {
    throw new Error('Version not found');
  }
  
  const version = metadata.versions[versionIndex];
  const currentFilePath = path.join(getEnvironmentUploadsDir(environmentName, false), originalFileName);
  
  // If deleting the current version
  if (version.versionId === metadata.currentVersion?.versionId) {
    // Remove current file
    if (fs.existsSync(currentFilePath)) {
      fs.unlinkSync(currentFilePath);
    }
    
    // Remove this version from metadata
    metadata.versions.splice(versionIndex, 1);
    
    // If there are other versions, promote the next most recent one
    if (metadata.versions.length > 0) {
      metadata.versions.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
      metadata.currentVersion = metadata.versions[0];
      
      // Copy the new current version to main location
      const newCurrentVersionPath = getFileVersionPath(environmentName, originalFileName, metadata.currentVersion.versionId);
      if (fs.existsSync(newCurrentVersionPath)) {
        fs.copyFileSync(newCurrentVersionPath, currentFilePath);
      }
    } else {
      metadata.currentVersion = null;
    }
  } else {
    // Deleting an older version
    const versionPath = getFileVersionPath(environmentName, originalFileName, versionId);
    if (fs.existsSync(versionPath)) {
      fs.unlinkSync(versionPath);
    }
    metadata.versions.splice(versionIndex, 1);
  }
  
  // Update or remove metadata
  if (metadata.versions.length === 0) {
    // Remove metadata file and directory if no versions left
    const metadataPath = getFileMetadataPath(environmentName, originalFileName);
    const versionsDir = getFileVersionsDir(environmentName, originalFileName);
    
    if (fs.existsSync(metadataPath)) {
      fs.unlinkSync(metadataPath);
    }
    
    if (fs.existsSync(versionsDir)) {
      try {
        fs.rmdirSync(versionsDir);
      } catch (error) {
        // Directory might not be empty, that's okay
      }
    }
  } else {
    writeFileMetadata(environmentName, originalFileName, metadata);
  }
  
  return metadata;
};

const getAllVersionedFiles = (environmentName) => {
  const envUploadsDir = getEnvironmentUploadsDir(environmentName, false);
  const versionsDir = getVersionsDir(environmentName);
  const files = [];
  
  // Get all files from main directory
  if (fs.existsSync(envUploadsDir)) {
    const mainFiles = fs.readdirSync(envUploadsDir);
    
    for (const fileName of mainFiles) {
      if (fileName.startsWith('.')) {
        continue; // Skip hidden directories like .versions
      }
      
      const filePath = path.join(envUploadsDir, fileName);
      const stats = fs.statSync(filePath);
      
      if (stats.isFile()) {
        const metadata = readFileMetadata(environmentName, fileName);
        files.push({
          originalFileName: fileName,
          currentVersion: metadata.currentVersion,
          totalVersions: metadata.versions.length,
          versions: metadata.versions,
          isImageFile: isImageFile(fileName),
          isTextFile: isTextFile(fileName),
          isPDFFile: isPDFFile(fileName),
          isVideoFile: isVideoFile(fileName),
          size: stats.size,
          lastModified: stats.mtime
        });
      }
    }
  }
  
  // Sort files by most recent upload date (newest first).
  // Prefer metadata.currentVersion.uploadedAt (ISO string). Fallback to filesystem mtime.
  files.sort((a, b) => {
    const getDate = (f) => {
      const v = f.currentVersion && f.currentVersion.uploadedAt ? new Date(f.currentVersion.uploadedAt) : null;
      if (v && !isNaN(v)) return v;
      const m = f.lastModified ? new Date(f.lastModified) : null;
      if (m && !isNaN(m)) return m;
      return new Date(0);
    };

    return getDate(b) - getDate(a);
  });

  return files;
};

// Setup storage for multer with versioned filename system
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const environmentName = getEnvironmentName(req);
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    cb(null, tempDir); // Store in temp first, then move to versioned location
  },
  filename: (req, file, cb) => {
    // Create a temporary filename for processing
    const tempFileName = uuidv4() + '.tmp';
    cb(null, tempFileName);
  }
});

const app = express();
app.disable('x-powered-by');
app.set('query parser', 'simple');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
  next();
});
app.get('/purify.min.js', (req, res) => res.sendFile(path.join(__dirname, 'node_modules/dompurify/dist/purify.min.js')));

// Behind Cloudflare Tunnel/nginx, Express must read X-Forwarded-For or every
// client shares the tunnel's IP and the login/reset rate limits collide.
const trustProxy = String(process.env.TRUST_PROXY || '').trim();
if (trustProxy) {
  const value =
    /^\d+$/.test(trustProxy)
      ? Number(trustProxy)
      : trustProxy === 'true'
        ? true
        : trustProxy;
  app.set('trust proxy', value);
  console.log(`[config] Trust proxy: ${trustProxy}`);
}

const server = http.createServer(app);
const io = new SocketIoServer(server);

/* ============================================================================
 * NEXT.JS INTEGRATION
 * Next renders every page (App Router + Tailwind); Express keeps the API,
 * Socket.IO and the authorization middleware in front of both.
 * ==========================================================================*/

let nextHandler = null;

async function startNext() {
  // Server components call the Express JSON API over loopback. Point them at
  // the port this process actually listens on (`-p` / PORT / default), not at
  // a hard-coded 8088, so `node server.js -p 9000` keeps working.
  if (!process.env.INTERNAL_BASE_URL) {
    const loopback = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
    process.env.INTERNAL_BASE_URL = `http://${loopback}:${port}`;
  }
  const { default: next } = await import('next');
  const nextApp = next({
    dev: process.env.NODE_ENV !== 'production',
    dir: __dirname,
    hostname: host,
    port: Number(port),
  });
  await nextApp.prepare();
  nextHandler = nextApp.getRequestHandler();
}

function servePage(req, res, rewriteUrl) {
  if (!nextHandler) {
    // Imported in tests without starting Next: keep the page route usable.
    res
      .status(200)
      .type('text/html')
      .send(
        '<!DOCTYPE html><html lang="vi"><body><div id="clipboard-root" data-can-edit="true"><p>AnySync</p></div></body></html>'
      );
    return;
  }
  if (rewriteUrl) req.url = rewriteUrl;
  nextHandler(req, res);
}

function errorPageUrl(status, title, message, extra = {}) {
  const params = new URLSearchParams({
    status: String(status),
    title,
    message,
  });
  if (extra.canCreateEnvironment && extra.environmentName) {
    params.set('claim', extra.environmentName);
  }
  return `/error?${params.toString()}`;
}

/* ============================================================================
 * AUTHENTICATION / AUTHORIZATION MIDDLEWARE
 * ==========================================================================*/

const PUBLIC_PATHS = new Set([
  '/login',
  '/login/mfa',
  '/setup',
  '/register',
  '/forgot-password',
  '/forgot-password/verify',
  '/ping',
  '/favicon.ico',
  '/guest/workspace',
  '/guest/resume',
]);
const PUBLIC_PREFIXES = [
  '/s/',
  '/socket.io/',
  '/api/',
  '/_next/',
  '/styles.css',
  '/robots.txt',
  '/auth.css',
  '/clipboard.js',
  '/rich-editor.js',
  '/quill.js',
  '/quill.snow.css',
  '/rich-editor.css',
  '/brand-icon.svg',
  '/icon.svg',
];

function isPublicPath(p) {
  if (PUBLIC_PATHS.has(p)) return true;
  return PUBLIC_PREFIXES.some((prefix) => p === prefix || p.startsWith(prefix));
}

function wantsHtml(req) {
  return String(req.headers.accept || '').includes('text/html');
}

// Only allow local redirect targets ("/foo"), never absolute or protocol-relative URLs.
function safeNext(value) {
  if (typeof value !== 'string') return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  return value;
}

function sanitizeNext(value) {
  return safeNext(value) || '/';
}

function renderAccessError(req, res, status, title, message, extra = {}) {
  if (!wantsHtml(req)) {
    res.status(status).type('text/plain').send(`${message}\n`);
    return;
  }
  if (!nextHandler) {
    res.status(status).type('text/plain').send(`${title}\n\n${message}\n`);
    return;
  }
  req.url = errorPageUrl(status, title, message, extra);
  res.status(status);
  nextHandler(req, res);
}

app.use((req, res, next) => {
  const cookies = parseCookies(req.headers.cookie || '');
  req.user = auth.verifySession(cookies[SESSION_COOKIE]);
  req.mfaChallenge = auth.readMfaChallenge(cookies[MFA_COOKIE]);
  req.shareGrants = auth.readShareGrants(cookies[SHARE_COOKIE]);
  req.shareVisits = auth.readShareVisits(cookies[VISITS_COOKIE]);
  req.guestGrants = {
    ...auth.readGuestGrants(cookies[GUEST_COOKIE] || ''),
    ...auth.readGuestGrants(req.get('x-guest-token') || ''),
  };
  req.auth = auth;

  // Upload clients may send the share token they stored locally instead of
  // relying on the cookie, so the token keeps working in strict cookie modes.
  const headerToken = req.get('x-share-token');
  const isUploadRequest =
    /(^|\/)(upload|paste-image)(\/|$)/.test(req.path) && !req.path.startsWith('/uploads/');
  if (headerToken && isUploadRequest) {
    const share = auth.getShare(String(headerToken));
    if (share && !share.password && auth.isShareUsable(share)) {
      req.shareGrants = {
        ...req.shareGrants,
        [share.environment]: { token: share.token, role: share.role, exp: null },
      };
    }
  }

  res.locals.currentUser = auth.publicUser(req.user);
  res.locals.authEnabled = authEnabled;
  res.locals.registrationOpen = registrationEnabled;
  res.locals.currentPath = req.path;
  next();
});

// Same-origin check for state changing requests (defence in depth next to SameSite=Lax).
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    if (new URL(origin).host === req.headers.host) return next();
  } catch {
    // ignore malformed origin and reject below
  }
  res.status(403).type('text/plain').send('Cross-origin request blocked\n');
});

// Internally reuse the legacy share handlers, including the password form.
app.all('/:code', (req, res, next) => {
  if (authEnabled && ['GET', 'POST'].includes(req.method)) {
    const share = auth.getShare(req.params.code);
    if (share && auth.sharePath(share) === `/${req.params.code}`) {
      req.url = `/s/${encodeURIComponent(req.params.code)}${req.url.slice(req.path.length)}`;
    }
  }
  next();
});

app.use((req, res, next) => {
  const p = req.path;

  if (isPublicPath(p)) return next();

  // First run: force the admin account setup before anything else.
  if (authEnabled && !auth.hasUsers()) {
    return res.redirect('/setup');
  }

  // The homepage is the public landing page or the signed-in dashboard. It is
  // not the "default" environment, so it must not be access-checked as one.
  if (
    req.method === 'GET' &&
    p === '/' &&
    (wantsHtml(req) || req.headers.rsc === '1') &&
    !req.query.textonly
  ) {
    return next();
  }

  // Share-link visitors have no account: they carry a signed rtc_share cookie
  // instead, and resolveAccess below decides what that grant opens.
  const hasShareGrants = Boolean(
    req.shareGrants && Object.keys(req.shareGrants).length > 0
  );
  const hasGuestGrants = Boolean(
    req.guestGrants && Object.keys(req.guestGrants).length > 0
  );
  const accountOnlyPath =
    p === '/admin' ||
    p.startsWith('/admin/') ||
    p === '/logout' ||
    p === '/account' ||
    p.startsWith('/account/') ||
    p === '/links' ||
    p.startsWith('/links/') ||
    p === '/boards' ||
    p.startsWith('/boards/') ||
    p === '/environments' ||
    p.startsWith('/environments/');

  if (
    authEnabled &&
    !req.user &&
    !((hasShareGrants || hasGuestGrants) && !accountOnlyPath)
  ) {
    // A browser, curl or an uptime monitor asking for the homepage should get
    // the login page instead of a JSON error. API clients keep the JSON 401.
    if (p === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
      return res.redirect('/login?next=%2F');
    }
    if (!wantsHtml(req)) {
      res.status(401).json({
        error: 'Authentication required',
        hint: 'Sign in at /login, then reuse the rtc_session cookie for API calls.',
      });
      return;
    }
    const next = encodeURIComponent(req.originalUrl || '/');
    return res.redirect(`/login?next=${next}`);
  }

  if (p === '/admin' || p.startsWith('/admin/')) {
    if (authEnabled && req.user.role !== 'admin') {
      return renderAccessError(req, res, 403, 'Không đủ quyền', 'Chỉ quản trị viên mới truy cập được trang này.');
    }
    return next();
  }

  if (
    p === '/logout' ||
    p === '/account' ||
    p.startsWith('/account/') ||
    p === '/links' ||
    p.startsWith('/links/') ||
    p === '/boards' ||
    p.startsWith('/boards/') ||
    p === '/environments' ||
    p.startsWith('/environments/')
  ) {
    return next();
  }

  // Everything else is environment scoped: /files, /env/files, /uploads/env/...,
  // /env/upload, /env/paste-image, /env/access, /env/...
  let environmentName;
  if (p.startsWith('/uploads/') || p === '/uploads') {
    const parts = p.split('/').filter(Boolean);
    environmentName = sanitizeFilename(parts[1] || 'default') || 'default';
  } else {
    environmentName = getEnvironmentName(req);
  }

  if (!authEnabled) {
    req.access = auth.resolveAccess(environmentName, null, {}, {});
    return next();
  }

  const access = auth.resolveAccess(environmentName, req.user, req.shareGrants, req.guestGrants);
  const needsManage = /\/access(\/|$)/.test(p);
  const needsWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  // Upload-only links may push files but still cannot edit text or delete.
  const isUploadRequest =
    /(^|\/)(upload|paste-image)(\/|$)/.test(p) && !p.startsWith('/uploads/');
  // Any visitor who can read an environment may mint a share link for it,
  // including viewers and anonymous share-link guests (viewer role only).
  const isShareLinkCreate = req.method === 'POST' && /\/share-links$/.test(p);

  if (needsManage && !access.canManage) {
    return renderAccessError(
      req,
      res,
      403,
      'Không đủ quyền',
      'Chỉ chủ sở hữu môi trường hoặc quản trị viên mới quản lý được chia sẻ.'
    );
  }

  if (!access.canRead) {
    if (access.canClaim) {
      return renderAccessError(
        req,
        res,
        404,
        'Môi trường chưa tồn tại',
        `Môi trường "${access.env}" chưa có ai sở hữu. Bạn có thể tạo nó và trở thành chủ sở hữu.`,
        { canCreateEnvironment: true, environmentName: access.env }
      );
    }
    return renderAccessError(
      req,
      res,
      403,
      'Không có quyền truy cập',
      `Bạn không được chia sẻ quyền truy cập môi trường "${access.env}". Hãy liên hệ chủ sở hữu hoặc quản trị viên.`
    );
  }

  if (
    needsWrite &&
    !access.canWrite &&
    !isShareLinkCreate &&
    !(isUploadRequest && access.canUpload)
  ) {
    return renderAccessError(
      req,
      res,
      403,
      'Chỉ được xem',
      'Bạn chỉ có quyền xem môi trường này, không thể thay đổi nội dung.'
    );
  }

  req.access = access;
  next();
});

app.use(express.static('public', {
  setHeaders: (res, filePath) => {
    // The workspace styles and scripts change often. Let browsers revalidate
    // them instead of keeping a stale layout for hours.
    if (/[/\\](styles|rich-editor|quill\.snow)\.css$|[/\\](clipboard|rich-editor|quill)\.js$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  },
}));
// Configure static file serving with proper MIME types for images and videos
app.use('/uploads', express.static(uploadsDir, {
  setHeaders: (res, path) => {
    // Set proper MIME types for common image formats
    const ext = path.toLowerCase().split('.').pop();
    const imageMimeTypes = {
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg', 
      'png': 'image/png',
      'gif': 'image/gif',
      'webp': 'image/webp',
      'svg': 'image/svg+xml',
      'bmp': 'image/bmp',
      'ico': 'image/x-icon',
      'tiff': 'image/tiff',
      'tif': 'image/tiff'
    };
    
    // Set proper MIME types for video formats
    const videoMimeTypes = {
      'mp4': 'video/mp4',
      'webm': 'video/webm',
      'avi': 'video/x-msvideo',
      'mov': 'video/quicktime',
      'mkv': 'video/x-matroska',
      'flv': 'video/x-flv',
      'wmv': 'video/x-ms-wmv',
      'm4v': 'video/x-m4v',
      'mpeg': 'video/mpeg',
      'mpg': 'video/mpeg',
      '3gp': 'video/3gpp',
      'ogv': 'video/ogg'
    };
    
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    if ((!imageMimeTypes[ext] && !videoMimeTypes[ext]) || ext === 'svg') {
      res.setHeader('Content-Disposition', 'attachment');
      res.setHeader('Content-Type', 'application/octet-stream');
    } else if (imageMimeTypes[ext]) {
      res.setHeader('Content-Type', imageMimeTypes[ext]);
      // Add caching headers for images
      res.setHeader('Cache-Control', 'private, no-store'); // 1 year
    } else if (videoMimeTypes[ext]) {
      res.setHeader('Content-Type', videoMimeTypes[ext]);
      // Add support for range requests (important for video seeking)
      res.setHeader('Accept-Ranges', 'bytes');
      // Add caching headers for videos
      res.setHeader('Cache-Control', 'private, no-store'); // 1 year
    }
  }
}));

app.use(express.urlencoded({ extended: false, parameterLimit: 100 }));
app.use(express.json({ limit: '50mb' })); // Increased limit for image paste data
app.use(bodyParser.text());
app.use((req, res, next) => {
  const body = req.body;
  if (body && typeof body === 'object' && (Array.isArray(body) || Object.entries(body).some(([key, value]) =>
    (req.is('application/json') && (key.startsWith('$') || key.includes('.'))) ||
    ['__proto__', 'prototype', 'constructor'].includes(key) ||
    (value !== null && typeof value === 'object')))) {
    return res.status(400).json({ error: 'Invalid request fields' });
  }
  next();
});

// Store shared text per environment and live-editor tab.
const readSharedTextFromFile = (environmentName, tabId = textStore.DEFAULT_TAB_ID) =>
  textStore.getText(environmentName, tabId);

const writeSharedTextToFile = (environmentName, text, tabId = textStore.DEFAULT_TAB_ID) => {
  textStore.setText(environmentName, tabId, text);

  // Clean up empty environment after text update
  setTimeout(() => cleanupEmptyEnvironment(environmentName), 1000);
};

const getSharedText = (environmentName, tabId = textStore.DEFAULT_TAB_ID) =>
  textStore.getText(environmentName, tabId);

// Initialize default environment
readSharedTextFromFile('default');

app.head('/ping', (req, res) => {
  res.status(200).end();
});

app.get('/ping', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Serve the brand favicon directly. Next.js links it with a query string, and
// the environment catch-all would otherwise swallow that request.
app.get(['/icon.svg', '/favicon.ico'], (req, res) => {
  if (req.path === '/favicon.ico') return res.redirect(302, '/icon.svg');
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=3600');
  return res.sendFile(path.join(__dirname, 'app', 'icon.svg'));
});

/* ============================================================================
 * JSON API FOR THE NEXT.JS PAGES
 * These endpoints are reachable without the guard, so each one enforces its
 * own access rules with the same helper the middleware uses.
 * ==========================================================================*/

function accessFor(environmentName, req) {
  if (!authEnabled) return auth.resolveAccess(environmentName, null, {}, {});
  return auth.resolveAccess(environmentName, req.user, req.shareGrants, req.guestGrants);
}

function publicUserOf(req) {
  return auth.publicUser(req.user);
}

app.get('/api/session', (req, res) => {
  res.json({
    authEnabled,
    setupRequired: authEnabled && !auth.hasUsers(),
    registrationOpen: registrationEnabled,
    user: publicUserOf(req),
  });
});

app.get('/api/mfa-challenge', (req, res) => {
  if (!req.mfaChallenge) {
    return res.status(401).json({ error: 'MFA challenge expired. Sign in again.' });
  }
  res.json({
    username: req.mfaChallenge.user.username,
    displayName: req.mfaChallenge.user.displayName || req.mfaChallenge.user.username,
    next: req.mfaChallenge.next || '/',
  });
});

app.get('/api/context', (req, res) => {
  const environmentName =
    sanitizeFilename(String(req.query.environment || 'default')) || 'default';
  const access = accessFor(environmentName, req);
  const base = {
    environment: access.env,
    environmentPath: ENV_URL(access.env),
    accessRole: access.role,
    accessSource: access.source,
    canEdit: access.canRead && access.canWrite,
    canUpload: access.canRead && access.canUpload,
    uploadMB: uploadMB(req),
    maxFiles: policy.maxFiles,
    guestMB: policy.guestMB,
    authenticated: !authEnabled || Boolean(req.user),
    shareToken: (req.shareGrants && req.shareGrants[access.env]?.token) || null,
    canManage: access.canRead && access.canManage,
    isAdmin: Boolean(req.user && req.user.role === 'admin'),
    currentUser: publicUserOf(req),
    canClaim: Boolean(access.canClaim),
  };
  if (access.canRead) {
    base.tabs = textStore.listTabs(access.env);
  }

  if (!access.canRead) {
    return res.status(access.canClaim ? 404 : 403).json({
      ...base,
      error: access.canClaim
        ? `Môi trường "${access.env}" chưa có ai sở hữu.`
        : `Bạn không được chia sẻ quyền truy cập môi trường "${access.env}".`,
    });
  }

  res.json(base);
});

app.get('/api/account', (req, res) => {
  if (authEnabled && !req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const user = publicUserOf(req);
  const ownedEnvironments = req.user
    ? auth.listEnvironments().filter((env) => env.ownerId === req.user.id).map(env => {
        const shares = auth.listShares(env.name);
        return { ...env, shareCount: shares.length, shareVisits: shares.reduce((sum, share) => sum + (Number(share.uses) || 0), 0) };
      })
    : [];
  res.json({
    user,
    ownedEnvironments,
    ok: req.query.ok || null,
    error: req.query.err || null,
  });
});

app.get('/api/account/mfa', async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    if (req.user.mfaEnabled) {
      return res.json({
        enabled: true,
        username: req.user.username,
        error: req.query.error || null,
      });
    }
    const setup = auth.startMfaSetup(req.user.id);
    const qrDataUrl = await QRCode.toDataURL(setup.otpauthUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0b1017', light: '#ffffff' },
    });
    res.json({
      enabled: false,
      username: req.user.username,
      secret: setup.secret,
      otpauthUrl: setup.otpauthUrl,
      qrDataUrl,
      error: req.query.error || null,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// The "/" path is a dashboard, not the default environment, so links to the
// default board have to spell it out.
function boardPath(name) {
  return name === 'default' ? '/default' : `/${encodeURIComponent(name)}`;
}

app.get('/api/home', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const user = req.user;
  const users = new Map(auth.listUsers().map((entry) => [entry.id, entry]));
  const environments = auth.listEnvironments();
  const visible = environments.filter(
    (env) => user.role === 'admin' || env.ownerId === user.id || Boolean(env.members[user.id])
  );

  let linksTotal = 0;
  let linksActive = 0;
  for (const env of environments) {
    for (const share of auth.listShares(env.name)) {
      if (share.createdBy !== user.id) continue;
      linksTotal += 1;
      if (shareState(share) === 'ok') linksActive += 1;
    }
  }

  const boards = visible
    .map((env) => {
      const owner = env.ownerId ? users.get(env.ownerId) : null;
      const role =
        env.ownerId === user.id
          ? 'owner'
          : user.role === 'admin'
            ? 'admin'
            : env.members[user.id] || 'viewer';
      return {
        name: env.name,
        path: boardPath(env.name),
        role,
        ownerName: String(env.ownerId || '').startsWith('guest_')
          ? 'Khách (dùng ngay)'
          : owner
            ? owner.displayName || owner.username
            : 'Chưa có chủ',
        memberCount: Object.keys(env.members || {}).length,
        shareCount: auth.listShares(env.name).length,
        shareVisits: auth.listShares(env.name).reduce((total, share) => total + (Number(share.uses) || 0), 0),
        createdAt: env.createdAt,
      };
    })
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  res.json({
    boards: boards.slice(0, 12),
    totalBoards: boards.length,
    ownedBoards: visible.filter((env) => env.ownerId === user.id).length,
    links: { total: linksTotal, active: linksActive },
    currentUser: publicUserOf(req),
  });
});

app.get('/api/links', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const links = [];
  for (const env of auth.listEnvironments()) {
    const access = auth.resolveAccess(env.name, req.user, {}, {});
    for (const share of auth.listShares(env.name)) {
      if (!access.canManage && !(access.canRead && share.createdBy === req.user.id)) continue;
      const state = shareState(share);
      links.push({
        id: share.id,
        environment: share.environment,
        environmentPath: boardPath(share.environment),
        url: `${currentBaseUrl(req)}${auth.sharePath(share)}`,
        slug: share.slug || null,
        role: share.role,
        allowUpload: Boolean(share.allowUpload),
        hasPassword: Boolean(share.password),
        label: share.label || null,
        createdAt: share.createdAt,
        expiresAt: share.expiresAt || null,
        maxUses: share.maxUses || null,
        uses: share.uses || 0,
        lastUsedAt: share.lastUsedAt || null,
        status: state === 'ok' ? 'active' : state,
        canManage: Boolean(access.canManage),
      });
    }
  }
  links.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const counts = { total: links.length, active: 0, expired: 0, revoked: 0, exhausted: 0 };
  for (const link of links) counts[link.status] += 1;

  res.json({
    links,
    counts,
    currentUser: publicUserOf(req),
  });
});

async function localUploadUsage(directory) {
  let bytes = 0;
  let files = 0;
  async function visit(dir) {
    let entries;
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    for (const entry of entries) {
      const item = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(item);
      else if (entry.isFile()) { bytes += (await fs.promises.stat(item)).size; files++; }
    }
  }
  await visit(directory);
  return { bytes, files };
}

let usageCache = null;
app.get('/api/admin/storage-list', async (req, res) => {
  if (!authEnabled || !req.user || req.user.role !== 'admin') return res.sendStatus(403);
  res.setHeader('Cache-Control', 'no-store');
  const { location, folder = '', cursor } = req.query;
  if (!['local', 's3'].includes(location) || typeof folder !== 'string' || folder.length > 1000 ||
      (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 4096))) return res.sendStatus(400);
  const parts = folder.split('/').filter(Boolean);
  if (parts.some(part => part === '.' || part === '..' || part !== sanitizeFilename(part)) ||
      (folder && !folder.endsWith('/'))) return res.sendStatus(400);
  try {
    if (location === 's3') {
      if (!s3.enabled) return res.status(400).json({ error: 'S3 chưa được cấu hình.' });
      const result = await s3.browse(parts.length ? parts.join('/') + '/' : '', cursor);
      return res.json(result);
    }
    let current = uploadsDir;
    for (const part of parts) {
      current = path.join(current, part);
      const stat = await fs.promises.lstat(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) return res.sendStatus(400);
    }
    const entries = await fs.promises.readdir(current, { withFileTypes: true });
    const folders = [];
    const files = [];
    for (const entry of entries) {
      if (entry.isDirectory()) folders.push([...parts, entry.name].join('/') + '/');
      else if (entry.isFile()) {
        const stat = await fs.promises.stat(path.join(current, entry.name));
        files.push({ name: entry.name, size: stat.size, modified: stat.mtime });
      }
    }
    folders.sort((a, b) => a.localeCompare(b));
    files.sort((a, b) => a.name.localeCompare(b.name));
    if (cursor && !/^\d{1,9}$/.test(cursor)) return res.sendStatus(400);
    const offset = Number(cursor || 0);
    const all = [...folders.map(name => ({ folder: name })), ...files.map(file => ({ file }))];
    const page = all.slice(offset, offset + 100);
    return res.json({
      folders: page.filter(item => item.folder).map(item => item.folder),
      files: page.filter(item => item.file).map(item => item.file),
      next: offset + page.length < all.length ? String(offset + page.length) : null,
    });
  } catch (error) {
    console.error('[storage-list]', error.message);
    return res.status(503).json({ error: 'Không thể đọc danh sách lưu trữ.' });
  }
});

app.get('/api/admin/usage', async (req, res) => {
  if (!authEnabled || !req.user || req.user.role !== 'admin') return res.sendStatus(403);
  res.setHeader('Cache-Control', 'no-store');
  if (usageCache && Date.now() - usageCache.at < 60000) return res.json(usageCache.data);
  const [local, remote] = await Promise.allSettled([localUploadUsage(uploadsDir), s3.usage()]);
  const data = {
    local: local.status === 'fulfilled' ? local.value : null,
    s3: remote.status === 'fulfilled' ? remote.value : null,
    s3Enabled: s3.enabled,
    measuredAt: new Date().toISOString(),
  };
  if (local.status === 'fulfilled' && remote.status === 'fulfilled') usageCache = { at: Date.now(), data };
  res.json(data);
});

app.get('/api/admin', async (req, res) => {
  if (!authEnabled) {
    return res.status(403).json({ error: 'Authentication is disabled' });
  }
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Chỉ quản trị viên mới truy cập được.' });
  }
  res.json({
    ...adminContext(req),
    upload: { ...policy, formats, scanner: await scannerStatus() },
    currentUser: publicUserOf(req),
    storage: {
      auth: auth.getStorageInfo(),
      files: s3.info(),
    },
    system: {
      version: APP_VERSION,
      node: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    },
  });
});

app.get('/api/access/:environment', (req, res) => {
  const env = sanitizeFilename(req.params.environment) || 'default';
  const access = accessFor(env, req);
  if (!access.canRead) {
    return res.status(access.canClaim ? 404 : 403).json({ error: 'Không có quyền truy cập.' });
  }
  if (!access.canManage) {
    return res.status(403).json({ error: 'Chỉ chủ sở hữu môi trường hoặc quản trị viên mới quản lý được chia sẻ.' });
  }

  const record = auth.getEnvironment(env) || { ownerId: null, members: {} };
  const shares = auth.listShares(env).map((share) => ({
    ...share,
    url: `${currentBaseUrl(req)}${auth.sharePath(share)}`,
    expired: Boolean(share.expiresAt && Date.parse(share.expiresAt) <= Date.now()),
    exhausted: Boolean(share.maxUses && share.uses >= share.maxUses),
  }));

  const members = Object.entries(record.members)
    .map(([userId, role]) => {
      const user = auth.findUserById(userId);
      if (!user) return null;
      return {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        role,
      };
    })
    .filter(Boolean);

  const owner = record.ownerId ? auth.findUserById(record.ownerId) : null;
  const guestOwner = Boolean(record.ownerId && String(record.ownerId).startsWith('guest_'));

  res.json({
    environmentName: env,
    environmentPath: ENV_URL(env),
    owner: owner
      ? { id: owner.id, username: owner.username, displayName: owner.displayName || owner.username }
      : guestOwner
        ? { id: record.ownerId, username: 'guest', displayName: 'Khách (dùng ngay)' }
        : null,
    members,
    shares,
    users: auth.listUsers(),
    ok: req.query.ok || null,
    error: req.query.err || null,
    currentUser: publicUserOf(req),
    authenticated: !authEnabled || Boolean(req.user),
    guestMB: policy.guestMB,
    isGuest: access.source === 'guest',
    canChooseRole: Boolean(req.user) && access.canManage,
  });
});

app.get('/api/share/:token', (req, res) => {
  const share = auth.getShare(req.params.token);
  const state = shareState(share, req);
  if (state !== 'ok') {
    return res.json({
      token: req.params.token,
      state,
      needsPassword: false,
      environmentName: null,
      role: null,
      label: null,
      error: null,
    });
  }

  const grant = req.shareGrants[share.environment];
  res.json({
    token: share.token,
    state,
    needsPassword: Boolean(share.password) && !(grant && grant.token === share.token),
    path: auth.sharePath(share),
    environmentName: share.environment,
    role: share.role,
    allowUpload: Boolean(share.allowUpload),
    label: share.label || null,
    error: req.query.error || null,
    currentUser: publicUserOf(req),
  });
});

/* ============================================================================
 * ACCOUNT / LOGIN / SHARE-LINK ROUTES
 * ==========================================================================*/

const ENV_URL = (env) => (env === 'default' ? '/' : `/${encodeURIComponent(env)}`);
const redirectWith = (res, base, key, message) =>
  res.redirect(`${base}${base.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(message)}`);

function currentBaseUrl(req) {
  const first = (value) => String(value || '').split(',')[0].trim();
  // Server components call the API over the loopback address, so the public
  // host has to travel with the request; otherwise generated links point at
  // 127.0.0.1.
  const host = first(req.get('x-forwarded-host')) || req.get('host') || 'localhost';
  const protocol = first(req.get('x-forwarded-proto')) || req.protocol || 'http';
  return `${protocol}://${host}`;
}

function authErrorMessage(error, fallback) {
  return error && error.message ? error.message : fallback;
}

/**
 * Link lifetime comes either from an exact datetime (`expiresAt`, as produced by
 * <input type="datetime-local">) or from a number of days. Returns an ISO string.
 */
function parseShareExpiry(body = {}) {
  if (body.expiresAt) {
    const timestamp = Date.parse(body.expiresAt);
    if (!Number.isFinite(timestamp)) throw new Error('Thời điểm hết hạn không hợp lệ.');
    if (timestamp <= Date.now()) throw new Error('Thời điểm hết hạn phải ở tương lai.');
    return new Date(timestamp).toISOString();
  }
  const days = Math.max(0, Math.min(3650, Number(body.expiresInDays) || 0));
  return days ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString() : null;
}

/* ---------------------------- guest workspaces --------------------------- */

function wantsJson(req) {
  return String(req.headers.accept || '').includes('application/json');
}

const guestCreateAttempts = new Map();

function guestCreationAllowed(ip) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const entry = guestCreateAttempts.get(ip) || { count: 0, first: now };
  if (now - entry.first > windowMs) {
    entry.count = 0;
    entry.first = now;
  }
  if (entry.count >= 30) {
    guestCreateAttempts.set(ip, entry);
    return false;
  }
  entry.count += 1;
  guestCreateAttempts.set(ip, entry);
  return true;
}

function guestCookieFrom(req) {
  return parseCookies(req.headers.cookie || '')[GUEST_COOKIE] || '';
}

// "Dùng ngay" creates a workspace owned by a guest identity. The signed token
// is kept on the device (localStorage + HttpOnly cookie) and is the only way to
// reopen and manage that workspace later.
app.post('/guest/workspace', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!auth.hasUsers()) return res.redirect('/setup');

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!guestCreationAllowed(ip)) {
    const message = 'Bạn đã tạo quá nhiều bảng tạm. Vui lòng thử lại sau.';
    if (wantsJson(req)) return res.status(429).json({ error: message });
    return res.redirect(`/?error=${encodeURIComponent(message)}`);
  }

  try {
    const ownerId = `guest_${crypto.randomBytes(12).toString('hex')}`;
    const environment = createFreshEnvironment(ownerId);
    const token = auth.createGuestToken(environment, ownerId);
    const { cookie } = auth.grantGuestAccess(guestCookieFrom(req), token);
    res.append('Set-Cookie', cookie);

    const payload = { ok: true, environment, path: ENV_URL(environment), token };
    if (wantsJson(req)) return res.json(payload);
    return res.redirect(payload.path);
  } catch (error) {
    console.error('[guest] Cannot create workspace:', error);
    const message = 'Không tạo được bảng tạm. Vui lòng thử lại.';
    if (wantsJson(req)) return res.status(500).json({ error: message });
    return res.redirect(`/?error=${encodeURIComponent(message)}`);
  }
});

// Re-attach a guest token stored in localStorage after cookies were cleared.
app.post('/guest/resume', (req, res) => {
  const token = String(
    (req.body && req.body.token) || req.get('x-guest-token') || ''
  ).trim();
  const grants = auth.readGuestGrants(token);
  const environment = Object.keys(grants)[0];

  if (!environment) {
    const message = 'Token không hợp lệ hoặc đã hết hạn.';
    if (wantsJson(req)) return res.status(400).json({ error: message });
    return res.redirect(`/?error=${encodeURIComponent(message)}`);
  }

  const record = auth.getEnvironment(environment);
  if (!record || record.ownerId !== grants[environment].gid) {
    const message = 'Bảng tạm này không còn thuộc quyền quản lý của token.';
    if (wantsJson(req)) return res.status(404).json({ error: message });
    return res.redirect(`/?error=${encodeURIComponent(message)}`);
  }

  const { cookie } = auth.grantGuestAccess(guestCookieFrom(req), token);
  res.append('Set-Cookie', cookie);
  const payload = { ok: true, environment, path: ENV_URL(environment) };
  if (wantsJson(req)) return res.json(payload);
  return res.redirect(payload.path);
});


/* ------------------------------- setup ---------------------------------- */

app.get('/setup', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (auth.hasUsers()) return res.redirect('/login');
  servePage(req, res);
});

function redirectSetupError(res, message, username = '', displayName = '', email = '') {
  const params = new URLSearchParams({ error: message });
  if (username) params.set('username', username);
  if (displayName) params.set('displayName', displayName);
  if (email) params.set('email', email);
  res.redirect(`/setup?${params.toString()}`);
}

app.post('/setup', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (auth.hasUsers()) {
    return redirectSetupError(res, 'Hệ thống đã có tài khoản. Hãy đăng nhập.');
  }

  const { username, displayName, email, password, confirm } = req.body || {};
  if (password !== confirm) {
    return redirectSetupError(res, 'Mật khẩu xác nhận không khớp.', username || '', displayName || '', email || '');
  }

  try {
    const user = auth.createUser({ username, password, displayName, email, role: 'admin' });
    // The first administrator owns the default environment.
    auth.ensureEnvironment('default', user.id);
    res.setHeader('Set-Cookie', auth.sessionCookie(user));
    res.redirect('/');
  } catch (error) {
    redirectSetupError(
      res,
      authErrorMessage(error, 'Không tạo được tài khoản.'),
      username || '',
      displayName || '',
      email || ''
    );
  }
});

/* ------------------------------- login / logout -------------------------- */

app.get('/login', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!auth.hasUsers()) return res.redirect('/setup');
  const next = safeNext(req.query.next);
  if (req.user) return res.redirect(next || '/');
  if (req.mfaChallenge) return res.redirect('/login/mfa');
  servePage(req, res);
});

function redirectLoginError(res, message, username = '', next = '') {
  const params = new URLSearchParams({ error: message });
  if (username) params.set('username', username);
  if (next) params.set('next', next);
  res.redirect(`/login?${params.toString()}`);
}

app.post('/login', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  const { username = '', password = '' } = req.body || {};
  const next = safeNext(req.body && req.body.next);
  const attemptKey = `${req.ip}|${String(username).toLowerCase()}`;

  if (!auth.canAttempt(attemptKey)) {
    return redirectLoginError(
      res,
      'Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau 15 phút.',
      username,
      next || ''
    );
  }

  const user = auth.authenticate(username, password);
  if (!user) {
    auth.failAttempt(attemptKey);
    return redirectLoginError(
      res,
      'Tên đăng nhập hoặc mật khẩu không đúng.',
      username,
      next || ''
    );
  }

  auth.clearAttempts(attemptKey);

  if (user.mfaEnabled) {
    res.setHeader('Set-Cookie', auth.mfaChallengeCookie(user, next || '/'));
    return res.redirect('/login/mfa');
  }

  res.setHeader('Set-Cookie', auth.sessionCookie(user));
  res.redirect(next || '/');
});

app.get('/login/mfa', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!req.mfaChallenge) return res.redirect('/login');
  servePage(req, res);
});

app.post('/login/mfa', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  const challenge = req.mfaChallenge;
  if (!challenge) return res.redirect('/login');

  const code = String((req.body && req.body.code) || '').replace(/\s+/g, '');
  const attemptKey = `mfa|${req.ip}|${challenge.user.id}`;
  if (!auth.canAttempt(attemptKey)) {
    return res.redirect(
      '/login/mfa?error=' + encodeURIComponent('Quá nhiều lần nhập sai. Vui lòng thử lại sau 15 phút.')
    );
  }
  if (!auth.verifyMfaCode(challenge.user.id, code)) {
    auth.failAttempt(attemptKey);
    return res.redirect(
      '/login/mfa?error=' + encodeURIComponent('Mã xác minh không đúng. Kiểm tra ứng dụng Google Authenticator.')
    );
  }

  auth.clearAttempts(attemptKey);
  const target = challenge.next || '/';
  res.setHeader('Set-Cookie', [auth.sessionCookie(challenge.user), auth.clearMfaCookie()]);
  res.redirect(target);
});

app.post('/logout', (req, res) => {
  res.setHeader('Set-Cookie', [auth.clearSessionCookie(), auth.clearMfaCookie()]);
  res.redirect('/login');
});

// Convenience link for the sidebar menu.
app.get('/logout', (req, res) => {
  res.setHeader('Set-Cookie', [auth.clearSessionCookie(), auth.clearMfaCookie()]);
  res.redirect('/login');
});

/* ------------------------------- registration --------------------------- */

app.get('/register', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!auth.hasUsers()) return res.redirect('/setup');
  if (!registrationEnabled) {
    return res.redirect('/login?msg=' + encodeURIComponent('Tự đăng ký đang tắt. Hãy nhờ quản trị viên tạo tài khoản.'));
  }
  servePage(req, res);
});

function redirectRegisterError(res, message, username = '', displayName = '', email = '') {
  const params = new URLSearchParams({ error: message });
  if (username) params.set('username', username);
  if (displayName) params.set('displayName', displayName);
  if (email) params.set('email', email);
  res.redirect(`/register?${params.toString()}`);
}

app.post('/register', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!auth.hasUsers()) return res.redirect('/setup');
  if (!registrationEnabled) {
    return res.redirect('/login?msg=' + encodeURIComponent('Tự đăng ký đang tắt.'));
  }
  const { username, displayName, email, password, confirm } = req.body || {};
  if (password !== confirm) {
    return redirectRegisterError(res, 'Mật khẩu xác nhận không khớp.', username || '', displayName || '', email || '');
  }
  try {
    const user = auth.createUser({ username, password, displayName, email, role: 'member' });
    res.setHeader('Set-Cookie', auth.sessionCookie(user));
    res.redirect('/');
  } catch (error) {
    redirectRegisterError(
      res,
      authErrorMessage(error, 'Không tạo được tài khoản.'),
      username || '',
      displayName || '',
      email || ''
    );
  }
});

/* ---------------------------- password reset ---------------------------- */

app.get('/forgot-password', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!auth.hasUsers()) return res.redirect('/setup');
  servePage(req, res);
});

app.post('/forgot-password', async (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!auth.hasUsers()) return res.redirect('/setup');

  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  const rateKey = `password-reset|${req.ip}`;
  if (!auth.canRequestPasswordReset(rateKey)) {
    return redirectWith(
      res,
      '/forgot-password',
      'error',
      'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau 15 phút.'
    );
  }
  auth.recordPasswordResetRequest(rateKey);

  const reset = auth.requestPasswordReset(email);
  if (reset) {
    try {
      const result = await mailer.sendPasswordReset({
        to: reset.user.email,
        code: reset.code,
        displayName: reset.user.displayName,
      });
      if (!result.sent && !result.devLogged) {
        console.warn('[mail] Password reset code created but SMTP is not configured.');
      }
    } catch (error) {
      console.error('[mail] Cannot send password reset email:', error.message);
    }
  }

  // Always the same response, so the page cannot be used to discover accounts.
  const params = new URLSearchParams({ sent: '1' });
  if (email) params.set('email', email);
  res.redirect(`/forgot-password/verify?${params.toString()}`);
});

app.get('/forgot-password/verify', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!auth.hasUsers()) return res.redirect('/setup');
  servePage(req, res);
});

app.post('/forgot-password/verify', (req, res) => {
  if (!authEnabled) return res.redirect('/');
  if (!auth.hasUsers()) return res.redirect('/setup');

  const { email = '', code = '', password = '', confirm = '' } = req.body || {};
  const cleanEmail = String(email).trim().toLowerCase();
  const back = (message) => {
    const params = new URLSearchParams({ error: message });
    if (cleanEmail) params.set('email', cleanEmail);
    res.redirect(`/forgot-password/verify?${params.toString()}`);
  };

  if (String(password).length < 8) {
    return back('Mật khẩu mới phải có ít nhất 8 ký tự.');
  }
  if (password !== confirm) {
    return back('Mật khẩu xác nhận không khớp.');
  }

  const user = auth.verifyPasswordReset(cleanEmail, code);
  if (!user) {
    return back('Mã OTP không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.');
  }

  try {
    auth.setPassword(user.id, password);
    res.redirect('/login?msg=' + encodeURIComponent('Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.'));
  } catch (error) {
    back(authErrorMessage(error, 'Không đổi được mật khẩu.'));
  }
});

/* ------------------------------- own account ---------------------------- */

app.get('/account', (req, res) => {
  servePage(req, res);
});

app.get('/account/mfa', (req, res) => {
  servePage(req, res);
});

app.post('/account/mfa/enable', (req, res) => {
  const code = String((req.body && req.body.code) || '').replace(/\s+/g, '');
  try {
    const updated = auth.enableMfa(req.user.id, code);
    res.setHeader('Set-Cookie', auth.sessionCookie(updated));
    redirectWith(res, '/account', 'ok', 'Đã bật xác minh 2 bước bằng Google Authenticator.');
  } catch (error) {
    redirectWith(res, '/account/mfa', 'error', authErrorMessage(error, 'Không bật được xác minh 2 bước.'));
  }
});

app.post('/account/mfa/disable', (req, res) => {
  const password = (req.body && req.body.password) || '';
  const code = String((req.body && req.body.code) || '').replace(/\s+/g, '');
  if (!auth.authenticate(req.user.username, password)) {
    return redirectWith(res, '/account', 'err', 'Mật khẩu hiện tại không đúng.');
  }
  if (!auth.verifyMfaCode(req.user.id, code)) {
    return redirectWith(res, '/account', 'err', 'Mã xác minh không đúng.');
  }
  try {
    const updated = auth.disableMfa(req.user.id);
    res.setHeader('Set-Cookie', auth.sessionCookie(updated));
    redirectWith(res, '/account', 'ok', 'Đã tắt xác minh 2 bước.');
  } catch (error) {
    redirectWith(res, '/account', 'err', authErrorMessage(error, 'Không tắt được xác minh 2 bước.'));
  }
});

app.post('/account/password', (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  if (!auth.authenticate(req.user.username, currentPassword)) {
    return redirectWith(res, '/account', 'err', 'Mật khẩu hiện tại không đúng.');
  }
  if (newPassword !== confirmPassword) {
    return redirectWith(res, '/account', 'err', 'Mật khẩu xác nhận không khớp.');
  }
  try {
    const updated = auth.setPassword(req.user.id, newPassword);
    res.setHeader('Set-Cookie', auth.sessionCookie(updated));
    redirectWith(res, '/account', 'ok', 'Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất.');
  } catch (error) {
    redirectWith(res, '/account', 'err', authErrorMessage(error, 'Không đổi được mật khẩu.'));
  }
});

app.post('/account/email', (req, res) => {
  try {
    auth.setEmail(req.user.id, (req.body && req.body.email) || '');
    redirectWith(res, '/account', 'ok', 'Đã cập nhật email nhận mã đặt lại mật khẩu.');
  } catch (error) {
    redirectWith(res, '/account', 'err', authErrorMessage(error, 'Không cập nhật được email.'));
  }
});

/* ------------------------------- environment creation ------------------- */

app.post('/environments/:environment/create', (req, res) => {
  const env = sanitizeFilename(req.params.environment) || '';
  if (!env || env === 'default') return redirectWith(res, '/', 'err', 'Tên môi trường không hợp lệ.');

  if (auth.shareCodeTaken(env)) return redirectWith(res, '/', 'err', 'Tên này đã được dùng cho liên kết chia sẻ.');
  const existing = auth.getEnvironment(env);
  if (existing) {
    return redirectWith(res, ENV_URL(env), 'err', 'Môi trường đã tồn tại, bạn không phải chủ sở hữu.');
  }

  auth.ensureEnvironment(env, req.user.id);
  res.redirect(ENV_URL(env.toLowerCase()));
});

// Create a fresh random board from the homepage dashboard.
app.post('/boards', (req, res) => {
  if (!req.user) return res.redirect('/login?next=%2F');
  const environment = createFreshEnvironment(req.user.id);
  res.redirect(`/${environment}`);
});

/* ------------------------------- admin panel ---------------------------- */

function maskMongoUri(uri) {
  if (!uri) return '';
  return uri.replace(/\/\/([^/@]+)@/, '//***@');
}

function adminShareList(req) {
  const shares = [];
  for (const env of auth.listEnvironments()) {
    const owner = env.ownerId ? auth.findUserById(env.ownerId) : null;
    for (const share of auth.listShares(env.name)) {
      const creator = share.createdBy ? auth.findUserById(share.createdBy) : null;
      shares.push({
        ...share,
        environment: env.name,
        ownerName: owner
          ? owner.displayName || owner.username
          : env.ownerId && env.ownerId.startsWith('guest_')
            ? 'Khách (dùng ngay)'
            : '—',
        createdByName: creator
          ? creator.displayName || creator.username
          : share.createdBy && share.createdBy.startsWith('guest_')
            ? 'Khách (dùng ngay)'
            : '—',
        url: `${currentBaseUrl(req)}${auth.sharePath(share)}`,
        expired: Boolean(share.expiresAt && Date.parse(share.expiresAt) <= Date.now()),
        exhausted: Boolean(share.maxUses && share.uses >= share.maxUses),
      });
    }
  }
  return shares.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function adminContext(req, extra = {}) {
  const shares = adminShareList(req);
  const environments = auth.listEnvironments()
    .map((env) => {
      const owner = env.ownerId ? auth.findUserById(env.ownerId) : null;
      return {
        ...env,
        ownerName: owner
          ? owner.displayName || owner.username
          : env.ownerId && env.ownerId.startsWith('guest_')
            ? 'Khách (dùng ngay)'
            : '—',
        memberCount: Object.keys(env.members).length,
        shareCount: shares.filter((share) => share.environment === env.name).length,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const users = auth.listUsers().map((user) => ({
    ...user,
    ownedEnvironmentCount: environments.filter((env) => env.ownerId === user.id).length,
    shareCount: shares.filter((share) => share.createdBy === user.id).length,
  }));

  const activeShares = shares.filter(
    (share) => !share.disabled && !share.expired && !share.exhausted
  ).length;

  return {
    users,
    environments,
    shares,
    stats: {
      users: users.length,
      admins: users.filter((user) => user.role === 'admin').length,
      disabledUsers: users.filter((user) => user.disabled).length,
      environments: environments.length,
      guestEnvironments: environments.filter((env) => String(env.ownerId || '').startsWith('guest_'))
        .length,
      shares: shares.length,
      activeShares,
    },
    config: {
      mongo: {
        uri: maskMongoUri(process.env.MONGODB_URI || ''),
        dbName: process.env.MONGODB_DB || 'realtime_clipboard',
      },
      s3: {
        endpoint: process.env.S3_ENDPOINT || '',
        region: process.env.S3_REGION || '',
        bucket: process.env.S3_BUCKET || '',
        accessKeyId: process.env.S3_ACCESS_KEY_ID
          ? `${process.env.S3_ACCESS_KEY_ID.slice(0, 4)}••••`
          : '',
        hasSecret: Boolean(process.env.S3_SECRET_ACCESS_KEY),
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
        prefix: process.env.S3_PREFIX || '',
      },
      mail: mailer.info(),
    },
    ok: req.query.ok || null,
    error: req.query.err || null,
    ...extra,
  };
}

app.get('/admin', (req, res) => {
  servePage(req, res);
});

app.post('/admin/upload-policy', (req, res) => {
  if (!authEnabled || req.user?.role !== 'admin') return res.sendStatus(403);
  try {
    const next = req.body?.reset === 'yes' ? defaults : parsePolicy(req.body || {});
    if (next === defaults) fs.rmSync(policyFile, { force: true });
    else {
      const fields = { memberMB: next.memberMB, guestMB: next.guestMB, maxFiles: next.maxFiles, scanEnabled: next.scanEnabled };
      for (const ext of next.extensions) fields[`ext_${ext}`] = 'on';
      fs.writeFileSync(`${policyFile}.tmp`, JSON.stringify(fields), { mode: 0o600 });
      fs.renameSync(`${policyFile}.tmp`, policyFile);
    }
    policy = next;
    redirectWith(res, '/admin', 'ok', 'Đã cập nhật cấu hình tải tệp.');
  } catch (error) {
    redirectWith(res, '/admin', 'err', error instanceof UploadError ? error.message : 'Không thể lưu cấu hình tải tệp.');
  }
});

app.post('/admin/users', (req, res) => {
  const { username, displayName, email, password, role } = req.body || {};
  try {
    auth.createUser({
      username,
      email,
      password,
      displayName,
      role: role === 'admin' ? 'admin' : 'member',
    });
    redirectWith(res, '/admin', 'ok', `Đã tạo tài khoản ${username}.`);
  } catch (error) {
    redirectWith(res, '/admin', 'err', authErrorMessage(error, 'Không tạo được tài khoản.'));
  }
});

app.post('/admin/users/:userId/email', (req, res) => {
  try {
    const user = auth.setEmail(req.params.userId, (req.body && req.body.email) || '');
    redirectWith(res, '/admin', 'ok', `Đã cập nhật email cho ${user.username}.`);
  } catch (error) {
    redirectWith(res, '/admin', 'err', authErrorMessage(error, 'Không cập nhật được email.'));
  }
});

app.post('/admin/users/:userId/role', (req, res) => {
  const role = req.body && req.body.role === 'admin' ? 'admin' : 'member';
  try {
    const user = auth.setRole(req.params.userId, role);
    redirectWith(res, '/admin', 'ok', `Đã đổi vai trò của ${user.username}.`);
  } catch (error) {
    redirectWith(res, '/admin', 'err', authErrorMessage(error, 'Không đổi được vai trò.'));
  }
});

app.post('/admin/users/:userId/status', (req, res) => {
  const disabled = req.body && (req.body.disabled === '1' || req.body.disabled === 'true');
  try {
    const user = auth.setDisabled(req.params.userId, disabled);
    redirectWith(res, '/admin', 'ok', `Đã ${disabled ? 'khoá' : 'mở khoá'} tài khoản ${user.username}.`);
  } catch (error) {
    redirectWith(res, '/admin', 'err', authErrorMessage(error, 'Không đổi được trạng thái.'));
  }
});

app.post('/admin/users/:userId/password', (req, res) => {
  const password = req.body && req.body.password;
  try {
    const user = auth.setPassword(req.params.userId, password);
    redirectWith(res, '/admin', 'ok', `Đã đặt lại mật khẩu cho ${user.username}.`);
  } catch (error) {
    redirectWith(res, '/admin', 'err', authErrorMessage(error, 'Không đặt lại được mật khẩu.'));
  }
});

app.post('/admin/users/:userId/mfa', (req, res) => {
  const target = auth.findUserById(req.params.userId);
  if (!target) return redirectWith(res, '/admin', 'err', 'Người dùng không tồn tại.');
  try {
    auth.resetMfa(target.id);
    redirectWith(res, '/admin', 'ok', `Đã tắt xác minh 2 bước cho ${target.username}.`);
  } catch (error) {
    redirectWith(res, '/admin', 'err', authErrorMessage(error, 'Không tắt được xác minh 2 bước.'));
  }
});

app.post('/admin/users/:userId/delete', (req, res) => {
  const target = auth.findUserById(req.params.userId);
  if (!target) return redirectWith(res, '/admin', 'err', 'Người dùng không tồn tại.');
  if (target.id === req.user.id) {
    return redirectWith(res, '/admin', 'err', 'Bạn không thể tự xoá tài khoản của mình.');
  }
  try {
    auth.deleteUser(target.id);
    redirectWith(res, '/admin', 'ok', `Đã xoá tài khoản ${target.username}.`);
  } catch (error) {
    redirectWith(res, '/admin', 'err', authErrorMessage(error, 'Không xoá được tài khoản.'));
  }
});

app.post('/admin/environments/:environment/owner', (req, res) => {
  const env = req.params.environment;
  const ownerId = (req.body && req.body.ownerId) || '';
  if (ownerId && !auth.findUserById(ownerId)) {
    return redirectWith(res, '/admin', 'err', 'Chủ sở hữu được chọn không tồn tại.');
  }
  auth.setEnvironmentOwner(env, ownerId || null);
  redirectWith(res, '/admin', 'ok', `Đã cập nhật chủ sở hữu môi trường ${env}.`);
});

app.post('/admin/shares/:environment/:shareId/delete', (req, res) => {
  const env = sanitizeFilename(req.params.environment) || 'default';
  try {
    auth.deleteShare(env, req.params.shareId);
    redirectWith(res, '/admin', 'ok', `Đã thu hồi liên kết trong môi trường ${env}.`);
  } catch (error) {
    redirectWith(res, '/admin', 'err', authErrorMessage(error, 'Không thu hồi được liên kết.'));
  }
});

/* ------------------------------- sharing & permissions ------------------ */

app.get(['/access', '/:environment/access'], (req, res) => {
  servePage(req, res);
});

app.post(['/access/shares', '/:environment/access/shares'], (req, res) => {
  const access = req.access;
  const env = access.env;
  const base = `${ENV_URL(env)}/access`;

  try {
    const canChooseRole = Boolean(req.user) && access.canManage;
    const role = canChooseRole && req.body.role === 'editor' ? 'editor' : 'viewer';
    const maxUses = Math.max(0, Math.min(100000, Number(req.body.maxUses) || 0));
    const share = auth.createShare({
      environment: env,
      role,
      allowUpload: canChooseRole && Boolean(req.body.allowUpload),
      createdBy: req.user ? req.user.id : null,
      label: req.body.label,
      slug: req.body.slug,
      password: req.body.password,
      expiresAt: parseShareExpiry(req.body),
      maxUses: maxUses || null,
    });
    redirectWith(res, base, 'ok', `Đã tạo liên kết chia sẻ quyền ${share.role}.`);
  } catch (error) {
    redirectWith(res, base, 'err', authErrorMessage(error, 'Không tạo được liên kết chia sẻ.'));
  }
});

app.post(['/access/shares/:shareId/delete', '/:environment/access/shares/:shareId/delete'], (req, res) => {
  const access = req.access;
  const env = access.env;
  const base = `${ENV_URL(env)}/access`;
  const removed = auth.deleteShare(env, req.params.shareId);
  redirectWith(res, base, removed ? 'ok' : 'err', removed ? 'Đã thu hồi liên kết chia sẻ.' : 'Liên kết không tồn tại.');
});

app.post(['/access/members', '/:environment/access/members'], (req, res) => {
  const access = req.access;
  const env = access.env;
  const base = `${ENV_URL(env)}/access`;

  try {
    const target = auth.findUserByUsername(req.body.username);
    if (!target) throw new Error('Không tìm thấy người dùng với tên đăng nhập đó.');
    if (target.disabled) throw new Error('Tài khoản này đang bị khoá.');
    const role = req.body.role === 'editor' ? 'editor' : 'viewer';
    auth.setMember(env, target.id, role);
    redirectWith(res, base, 'ok', `Đã cấp quyền ${role} cho ${target.username}.`);
  } catch (error) {
    redirectWith(res, base, 'err', authErrorMessage(error, 'Không cấp được quyền.'));
  }
});

app.post(['/access/members/:userId/delete', '/:environment/access/members/:userId/delete'], (req, res) => {
  const access = req.access;
  const env = access.env;
  const base = `${ENV_URL(env)}/access`;
  const removed = auth.removeMember(env, req.params.userId);
  redirectWith(res, base, removed ? 'ok' : 'err', removed ? 'Đã thu hồi quyền truy cập.' : 'Thành viên không tồn tại.');
});

// Quick share dialog used by the clipboard header. Anyone who can read the
// environment can create a viewer link; only the signed-in owner (or an admin)
// may hand out editor or upload permission. Guests always get "viewer".
app.post(['/share-links', '/:environment/share-links'], (req, res) => {
  const access = req.access;
  const env = access.env;
  const canChooseRole = Boolean(req.user) && access.canManage;
  let role = canChooseRole && req.body.role === 'editor' ? 'editor' : 'viewer';
  const allowUpload = canChooseRole && Boolean(req.body.allowUpload);

  try {
    if (req.body.password != null && (typeof req.body.password !== 'string' || req.body.password.length > 128)) {
      return res.status(400).json({ error: 'Mật khẩu liên kết phải có tối đa 128 ký tự.' });
    }
    const share = auth.createShare({
      environment: env,
      role,
      allowUpload,
      password: req.body.password || null,
      createdBy: req.user ? req.user.id : null,
      slug: req.body.slug,
      label: req.body.label,
      expiresAt: parseShareExpiry(req.body),
      maxUses: Math.max(0, Math.min(100000, Number(req.body.maxUses) || 0)) || null,
    });
    const path = auth.sharePath(share);
    res.json({
      ok: true,
      slug: share.slug,
      token: share.token,
      role: share.role,
      allowUpload: share.allowUpload,
      expiresAt: share.expiresAt,
      path,
      url: `${currentBaseUrl(req)}${path}`,
    });
  } catch (error) {
    const status =
      error.code === 'DUPLICATE_SLUG' ? 409 : error.code === 'INVALID_SLUG' ? 400 : 400;
    res.status(status).json({ error: authErrorMessage(error, 'Không tạo được liên kết chia sẻ.') });
  }
});

/* ------------------------------- share links ---------------------------- */

function matchingGrant(req, share) {
  const grant = req?.shareGrants?.[share.environment];
  return grant?.token === share.token && grant.exp > Date.now() ? grant : null;
}

function shareState(share, req) {
  if (!share) return 'missing';
  if (share.disabled) return 'revoked';
  if (share.expiresAt && Date.parse(share.expiresAt) <= Date.now()) return 'expired';
  if (share.maxUses && share.uses >= share.maxUses && !matchingGrant(req, share) &&
      !req?.shareVisits?.has(share.id)) return 'exhausted';
  return 'ok';
}

app.get('/s/:token', (req, res) => {
  const share = auth.getShare(req.params.token);
  const state = shareState(share, req);
  if (state !== 'ok') {
    return servePage(req, res);
  }

  const grant = req.shareGrants[share.environment];
  if (!share.password || (grant && grant.token === share.token)) {
    return grantAndRedirect(req, res, share);
  }

  servePage(req, res);
});

app.post('/s/:token', (req, res) => {
  const share = auth.getShare(req.params.token);
  const state = shareState(share, req);
  if (state !== 'ok') {
    return res.redirect(`/s/${encodeURIComponent(req.params.token)}`);
  }

  if (!auth.verifySharePassword(share, req.body && req.body.password)) {
    return res.redirect(
      `${auth.sharePath(share)}?error=` +
        encodeURIComponent('Mật khẩu không đúng.')
    );
  }

  return grantAndRedirect(req, res, share);
});

function grantAndRedirect(req, res, share) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'HEAD' || /prefetch/i.test(req.get('sec-purpose') || req.get('purpose') || '')) {
    return res.sendStatus(204);
  }
  const visitsCookie = auth.registerShareUse(share, req.shareVisits, matchingGrant(req, share));
  const { grants, cookie } = auth.grantShareAccess(req.shareGrants, share, req.shareVisits.get(share.id));
  req.shareGrants = grants;
  res.setHeader('Set-Cookie', [cookie, visitsCookie]);
  res.redirect(ENV_URL(share.environment));
}

// Keep backward compatibility for root route - MUST come before /:environment? route
app.get('/files', (req, res) => {
  try {
    const versionedFiles = getAllVersionedFiles('default');
    
    if (req.query.json) {
      if (req.query.versions === 'true') {
        // Return detailed version information
        res.json(versionedFiles);
      } else {
        // Return simple file list (just names)
        const fileNames = versionedFiles.map(file => file.originalFileName);
        res.json(fileNames);
      }
    } else {
      // Text format for curl/wget compatibility
      if (req.query.versions === 'true') {
        // Show version information in text format
        const output = versionedFiles.map(file => 
          `${file.originalFileName} (${file.totalVersions} version${file.totalVersions !== 1 ? 's' : ''})`
        ).join('\n');
        res.send(output + '\n');
      } else {
        // Simple file list
        const fileNames = versionedFiles.map(file => file.originalFileName);
        res.send(fileNames.join('\n') + '\n');
      }
    }
  } catch (error) {
    console.error('Error listing files:', error);
    if (req.query.json) {
      res.status(500).json({ error: 'Failed to list files' });
    } else {
      res.status(500).send('Error listing files\n');
    }
  }
});

// Specific routes moved below - generic /:environment? routes are at the end of the file

app.get('/:environment/files', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  
  try {
    const versionedFiles = getAllVersionedFiles(sanitizedEnv);
    
    if (req.query.json) {
      if (req.query.versions === 'true') {
        // Return detailed version information
        res.json(versionedFiles);
      } else {
        // Return simple file list (just names)
        const fileNames = versionedFiles.map(file => file.originalFileName);
        res.json(fileNames);
      }
    } else {
      // Text format for curl/wget compatibility
      if (req.query.versions === 'true') {
        // Show version information in text format
        const output = versionedFiles.map(file => 
          `${file.originalFileName} (${file.totalVersions} version${file.totalVersions !== 1 ? 's' : ''})`
        ).join('\n');
        res.send(output + '\n');
      } else {
        // Simple file list
        const fileNames = versionedFiles.map(file => file.originalFileName);
        res.send(fileNames.join('\n') + '\n');
      }
    }
  } catch (error) {
    console.error('Error listing files:', error);
    if (req.query.json) {
      res.status(500).json({ error: 'Failed to list files' });
    } else {
      res.status(500).send('Error listing files\n');
    }
  }
});

async function tryS3Download(res, environmentName, fileName, versionId, { attachment = true } = {}) {
  if (!s3.enabled) return false;
  try {
    let key;
    if (versionId) {
      const metadata = readFileMetadata(environmentName, fileName);
      const version = (metadata.versions || []).find((item) => item.versionId === versionId);
      if (!version) return false;
      key =
        version.versionId === metadata.currentVersion?.versionId
          ? s3.fileKey(environmentName, fileName)
          : s3.versionKey(environmentName, fileName, version.fileName);
    } else {
      key = s3.fileKey(environmentName, fileName);
    }
    if (!(await s3.exists(key))) return false;
    const url = await s3.signedDownloadUrl(key, 600, attachment ? fileName : null);
    res.redirect(302, url);
    return true;
  } catch (error) {
    console.error('[s3] Cannot presign download, falling back to disk:', error.message);
    return false;
  }
}

app.get('/:environment/files/:filename', async (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const filename = sanitizeFilename(req.params.filename);
  
  // Check if a specific version is requested
  const versionId = req.query.version;
  if (await tryS3Download(res, sanitizedEnv, filename, versionId)) return;
  let filepath;
  
  if (versionId) {
    // Serve specific version
    filepath = getFileVersionPath(sanitizedEnv, filename, versionId);
    if (!filepath || !fs.existsSync(filepath)) {
      return res.status(404).send('Version not found\n');
    }
  } else {
    // Serve latest version (current file)
    const envUploadsDir = getEnvironmentUploadsDir(sanitizedEnv);
    filepath = path.join(envUploadsDir, filename);
    
    if (!fs.existsSync(filepath)) {
      return res.status(404).send('File not found\n');
    }
  }

  res.download(filepath, filename, (err) => {
    if (err) {
      // Handle connection aborted errors (client disconnected)
      if (err.code === 'ECONNABORTED' || err.message.includes('aborted')) {
        console.log(`Download aborted by client: ${filename}`);
        return; // Client already disconnected, no response needed
      }
      
      console.error('Error downloading the file:', err);
      if (!res.headersSent) {
        res.status(500).send('Error downloading the file\n');
      }
    }
  });
});

// Keep backward compatibility for root route
app.get('/files/:filename', async (req, res) => {
  const filename = sanitizeFilename(req.params.filename);
  
  // Check if a specific version is requested
  const versionId = req.query.version;
  if (await tryS3Download(res, 'default', filename, versionId)) return;
  let filepath;
  
  if (versionId) {
    // Serve specific version
    filepath = getFileVersionPath('default', filename, versionId);
    if (!filepath || !fs.existsSync(filepath)) {
      return res.status(404).send('Version not found\n');
    }
  } else {
    // Serve latest version (current file)
    const envUploadsDir = getEnvironmentUploadsDir('default');
    filepath = path.join(envUploadsDir, filename);
    
    if (!fs.existsSync(filepath)) {
      return res.status(404).send('File not found\n');
    }
  }

  res.download(filepath, filename, (err) => {
    if (err) {
      // Handle connection aborted errors (client disconnected)
      if (err.code === 'ECONNABORTED' || err.message.includes('aborted')) {
        console.log(`Download aborted by client: ${filename}`);
        return; // Client already disconnected, no response needed
      }
      
      console.error('Error downloading the file:', err);
      if (!res.headersSent) {
        res.status(500).send('Error downloading the file\n');
      }
    }
  });
});

// Text preview endpoints
app.get('/:environment/files/:filename/preview', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const filename = sanitizeFilename(req.params.filename);
  
  // Check if this is a text file
  if (!isTextFile(filename)) {
    return res.status(400).json({ error: 'File is not a text file' });
  }
  
  // Check if a specific version is requested
  const versionId = req.query.version;
  let filepath;
  
  if (versionId) {
    // Serve specific version
    filepath = getFileVersionPath(sanitizedEnv, filename, versionId);
    if (!filepath || !fs.existsSync(filepath)) {
      return res.status(404).json({ error: 'Version not found' });
    }
  } else {
    // Serve latest version (current file)
    const envUploadsDir = getEnvironmentUploadsDir(sanitizedEnv);
    filepath = path.join(envUploadsDir, filename);
    
    if (!fs.existsSync(filepath)) {
      return res.status(404).json({ error: 'File not found' });
    }
  }

  try {
    // Check file size to prevent loading very large files
    const stats = fs.statSync(filepath);
    const maxPreviewSize = 1024 * 1024; // 1MB limit for preview
    
    if (stats.size > maxPreviewSize) {
      return res.status(413).json({ 
        error: 'File too large for preview', 
        maxSize: maxPreviewSize,
        actualSize: stats.size
      });
    }
    
    const content = fs.readFileSync(filepath, 'utf8');
    const ext = path.extname(filename).toLowerCase();
    
    res.json({
      filename: filename,
      extension: ext,
      size: stats.size,
      content: content
    });
  } catch (error) {
    console.error('Error reading file for preview:', error);
    if (error.code === 'ENOENT') {
      res.status(404).json({ error: 'File not found' });
    } else if (error.message.includes('invalid encoding')) {
      res.status(415).json({ error: 'File contains binary data and cannot be previewed as text' });
    } else {
      res.status(500).json({ error: 'Failed to read file' });
    }
  }
});

// Keep backward compatibility for root route
app.get('/files/:filename/preview', (req, res) => {
  const filename = sanitizeFilename(req.params.filename);
  
  // Check if this is a text file
  if (!isTextFile(filename)) {
    return res.status(400).json({ error: 'File is not a text file' });
  }
  
  // Check if a specific version is requested
  const versionId = req.query.version;
  let filepath;
  
  if (versionId) {
    // Serve specific version
    filepath = getFileVersionPath('default', filename, versionId);
    if (!filepath || !fs.existsSync(filepath)) {
      return res.status(404).json({ error: 'Version not found' });
    }
  } else {
    // Serve latest version (current file)
    const envUploadsDir = getEnvironmentUploadsDir('default');
    filepath = path.join(envUploadsDir, filename);
    
    if (!fs.existsSync(filepath)) {
      return res.status(404).json({ error: 'File not found' });
    }
  }

  try {
    // Check file size to prevent loading very large files
    const stats = fs.statSync(filepath);
    const maxPreviewSize = 1024 * 1024; // 1MB limit for preview
    
    if (stats.size > maxPreviewSize) {
      return res.status(413).json({ 
        error: 'File too large for preview', 
        maxSize: maxPreviewSize,
        actualSize: stats.size
      });
    }
    
    const content = fs.readFileSync(filepath, 'utf8');
    const ext = path.extname(filename).toLowerCase();
    
    res.json({
      filename: filename,
      extension: ext,
      size: stats.size,
      content: content
    });
  } catch (error) {
    console.error('Error reading file for preview:', error);
    if (error.code === 'ENOENT') {
      res.status(404).json({ error: 'File not found' });
    } else if (error.message.includes('invalid encoding')) {
      res.status(415).json({ error: 'File contains binary data and cannot be previewed as text' });
    } else {
      res.status(500).json({ error: 'Failed to read file' });
    }
  }
});

// PDF preview endpoints
app.get('/:environment/files/:filename/pdf-preview', (req, res) => {
  try {
    const environmentName = req.params.environment || 'default';
    const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
    const filename = req.params.filename;
    if (!filename || filename !== sanitizeFilename(filename) || filename === '.' || filename === '..') {
      return res.status(400).json({ error: 'Invalid filename' });
    }
    const filePath = path.join(getEnvironmentUploadsDir(sanitizedEnv), filename);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    if (!isPDFFile(filename)) {
      return res.status(415).json({ error: 'File is not a PDF' });
    }

    // Set appropriate headers for PDF preview
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-store');
    
    // Stream the PDF file
    const readStream = fs.createReadStream(filePath);
    readStream.pipe(res);
  } catch (error) {
    console.error('Error serving PDF for preview:', error);
    res.status(500).json({ error: 'Failed to serve PDF file' });
  }
});

app.get('/files/:filename/pdf-preview', (req, res) => {
  try {
    const filename = req.params.filename;
    if (!filename || filename !== sanitizeFilename(filename) || filename === '.' || filename === '..') {
      return res.status(400).json({ error: 'Invalid filename' });
    }
    const filePath = path.join(uploadsDir, 'default', filename);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    if (!isPDFFile(filename)) {
      return res.status(415).json({ error: 'File is not a PDF' });
    }

    // Set appropriate headers for PDF preview
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-store');
    
    // Stream the PDF file
    const readStream = fs.createReadStream(filePath);
    readStream.pipe(res);
  } catch (error) {
    console.error('Error serving PDF for preview:', error);
    res.status(500).json({ error: 'Failed to serve PDF file' });
  }
});

const GUEST_UPLOAD_LIMIT_BYTES = 50 * 1024 * 1024;
const uploadMB = req => authEnabled && !req.user ? policy.guestMB : policy.memberMB;

function validateUpload(req, name, bytes) {
  if (!allowedName(name, policy.extensions)) {
    const ext = typeof name === 'string' ? path.extname(name).toLowerCase() : '';
    throw new UploadError(415, `Định dạng hoặc tên tệp${/^\.[a-z0-9]{1,12}$/.test(ext) ? ` (${ext})` : ''} không được hỗ trợ.`);
  }
  if (bytes > uploadMB(req) * 1024 * 1024) throw sizeError(req);
}

function sizeError(req) {
  return new UploadError(413, `Tệp vượt quá dung lượng cho phép. Tối đa ${uploadMB(req)} MiB mỗi tệp.`);
}

function uploadMiddlewareFor(req) {
  return multer({ storage, limits: { fileSize: uploadMB(req) * 1024 * 1024 + 1, files: policy.maxFiles, fields: 20 },
    fileFilter(request, file, done) {
      try { validateUpload(request, file.originalname, 0); }
      catch (error) { return done(error); }
      done(null, true);
    },
  }).any();
}

function multipartFailure(req, res, error) {
  if (error.code === 'LIMIT_FILE_SIZE') return uploadFailure(res, sizeError(req));
  if (error.code === 'LIMIT_FILE_COUNT') return res.status(413).json({ error: `Chỉ được tải tối đa ${policy.maxFiles} tệp mỗi lần.` });
  return uploadFailure(res, error);
}

// Chunked upload endpoints with environment support
app.post(['/:environment/upload/initiate', '/upload/initiate'], (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  
  console.log('Upload initiate request:', req.body);
  const { fileName, fileSize, totalChunks } = req.body;
  
  if (!fileName || !fileSize || !totalChunks) {
    console.log('Missing parameters:', { fileName, fileSize, totalChunks });
    return res.status(400).json({ error: 'Missing required parameters' });
  }

  if (!Number.isSafeInteger(fileSize) || fileSize <= 0 ||
      !Number.isSafeInteger(totalChunks) || totalChunks < 1 || totalChunks > 1024) {
    return res.status(400).json({ error: 'Invalid upload parameters' });
  }
  try { validateUpload(req, fileName, fileSize); }
  catch (error) { return uploadFailure(res, error); }

  const uploadId = uuidv4();
  const originalFileName = sanitizeFilename(fileName); // Keep original name (sanitized)
  
  uploadSessions.set(uploadId, {
    fileName: originalFileName, // Use original filename
    originalFileName: fileName,
    fileSize: parseInt(fileSize),
    totalChunks: parseInt(totalChunks),
    uploadedChunks: 0,
    chunks: new Map(),
    createdAt: new Date(),
    environmentName: sanitizedEnv
  });

  res.json({ uploadId, fileName: originalFileName });
});


app.post('/:environment/upload/chunk', (req, res) => {
  const busboy = Busboy({ headers: req.headers, limits: { fileSize: GUEST_UPLOAD_LIMIT_BYTES, files: 1, fields: 8 } });
  let uploadId, chunkIndex, chunk;

  busboy.on('field', (fieldname, val) => {
    if (fieldname === 'uploadId') uploadId = val;
    if (fieldname === 'chunkIndex') chunkIndex = parseInt(val);
  });

  busboy.on('file', (fieldname, file, info) => {
    const chunks = [];
    file.on('data', (data) => {
      chunks.push(data);
    });
    file.on('end', () => {
      if (!file.truncated) chunk = Buffer.concat(chunks);
    });
  });

  busboy.on('finish', () => {
    if (!uploadId || chunkIndex === undefined || !chunk) {
      return res.status(400).json({ error: 'Missing chunk data' });
    }

    const session = uploadSessions.get(uploadId);
    if (!session) {
      return res.status(404).json({ error: 'Upload session not found' });
    }

    if (!Number.isSafeInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks || session.completing) return res.sendStatus(400);
    const previous = session.chunks.get(chunkIndex);
    const bytes = (session.bytes || 0) - (previous ? fs.statSync(previous).size : 0) + chunk.length;
    if (bytes > session.fileSize || bytes > uploadMB(req) * 1024 * 1024) return uploadFailure(res, sizeError(req));
    session.bytes = bytes;
    // Store chunk in temporary directory
    const chunkPath = path.join(tempDir, `${uploadId}_chunk_${chunkIndex}`);
    fs.writeFileSync(chunkPath, chunk);
    
    session.chunks.set(chunkIndex, chunkPath);
    session.uploadedChunks = session.chunks.size;
    session.lastActivity = new Date(); // Track activity for stale session detection

    res.json({ 
      success: true, 
      uploadedChunks: session.uploadedChunks,
      totalChunks: session.totalChunks
    });
  });

  busboy.on('error', (err) => {
    console.error('Busboy error:', err);
    res.status(500).json({ error: 'Upload error' });
  });

  req.pipe(busboy);
});

// Backward compatibility for chunk upload
app.post('/upload/chunk', (req, res) => {
  const busboy = Busboy({ headers: req.headers, limits: { fileSize: GUEST_UPLOAD_LIMIT_BYTES, files: 1, fields: 8 } });
  let uploadId, chunkIndex, chunk;

  busboy.on('field', (fieldname, val) => {
    if (fieldname === 'uploadId') uploadId = val;
    if (fieldname === 'chunkIndex') chunkIndex = parseInt(val);
  });

  busboy.on('file', (fieldname, file, info) => {
    const chunks = [];
    file.on('data', (data) => {
      chunks.push(data);
    });
    file.on('end', () => {
      if (!file.truncated) chunk = Buffer.concat(chunks);
    });
  });

  busboy.on('finish', () => {
    if (!uploadId || chunkIndex === undefined || !chunk) {
      return res.status(400).json({ error: 'Missing chunk data' });
    }

    const session = uploadSessions.get(uploadId);
    if (!session) {
      return res.status(404).json({ error: 'Upload session not found' });
    }

    if (!Number.isSafeInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks || session.completing) return res.sendStatus(400);
    const previous = session.chunks.get(chunkIndex);
    const bytes = (session.bytes || 0) - (previous ? fs.statSync(previous).size : 0) + chunk.length;
    if (bytes > session.fileSize || bytes > uploadMB(req) * 1024 * 1024) return uploadFailure(res, sizeError(req));
    session.bytes = bytes;
    // Store chunk in temporary directory
    const chunkPath = path.join(tempDir, `${uploadId}_chunk_${chunkIndex}`);
    fs.writeFileSync(chunkPath, chunk);
    
    session.chunks.set(chunkIndex, chunkPath);
    session.uploadedChunks = session.chunks.size;
    session.lastActivity = new Date(); // Track activity for stale session detection

    res.json({ 
      success: true, 
      uploadedChunks: session.uploadedChunks,
      totalChunks: session.totalChunks
    });
  });

  busboy.on('error', (err) => {
    console.error('Busboy error:', err);
    res.status(500).json({ error: 'Upload error' });
  });

  req.pipe(busboy);
});

// Stream in order: do not retain the chunks and a second whole-file buffer during scanning.
async function assembleUpload(session) {
  const target = path.join(tempDir, uuidv4() + '.tmp');
  async function* parts() {
    for (let i = 0; i < session.totalChunks; i++) {
      yield* fs.createReadStream(session.chunks.get(i));
    }
  }
  try {
    await pipeline(parts(), fs.createWriteStream(target, { flags: 'wx', mode: 0o600 }));
    if ((await fs.promises.stat(target)).size !== session.fileSize) throw new Error('Incomplete upload');
    return target;
  } catch (error) {
    await fs.promises.rm(target, { force: true });
    throw error;
  }
}

app.post('/:environment/upload/complete', async (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const { uploadId } = req.body;
  
  if (!uploadId) {
    return res.status(400).json({ error: 'Missing uploadId' });
  }

  const session = uploadSessions.get(uploadId);
  if (!session) {
    return res.status(404).json({ error: 'Upload session not found' });
  }

  if (session.uploadedChunks !== session.totalChunks) {
    return res.status(400).json({ 
      error: 'Incomplete upload',
      uploaded: session.uploadedChunks,
      total: session.totalChunks
    });
  }

  try {
    if (session.completing || session.bytes !== session.fileSize) return res.sendStatus(400);
    session.completing = true;
    const tempPath = await assembleUpload(session);

    // Use versioning system to handle the file
    const { versionInfo, metadata } = await createNewVersion(
      req,
      session.environmentName || sanitizedEnv,
      session.fileName,
      session.fileSize,
      tempPath
    );

    // Clean up temporary file
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }

    // Clean up chunk files after successful write
    for (let i = 0; i < session.totalChunks; i++) {
      const chunkPath = session.chunks.get(i);
      if (chunkPath && fs.existsSync(chunkPath)) {
        fs.unlinkSync(chunkPath);
      }
    }
    
    // Clean up session
    uploadSessions.delete(uploadId);
    
    // Emit to both the environment room and broadcast to all (for better compatibility)
    io.to(session.environmentName || sanitizedEnv).emit('fileUpdate');
    res.json({ 
      success: true, 
      fileName: session.fileName,
      versionInfo,
      totalVersions: metadata.versions.length
    });
    
  } catch (error) {
    console.error('Error combining chunks:', error);
    
    // Clean up failed upload
    session.chunks.forEach(chunkPath => {
      if (fs.existsSync(chunkPath)) {
        fs.unlinkSync(chunkPath);
      }
    });
    uploadSessions.delete(uploadId);
    
    return uploadFailure(res, error);
  }
});

// Backward compatibility for root route
app.post('/upload/complete', async (req, res) => {
  const { uploadId } = req.body;
  
  if (!uploadId) {
    return res.status(400).json({ error: 'Missing uploadId' });
  }

  const session = uploadSessions.get(uploadId);
  if (!session) {
    return res.status(404).json({ error: 'Upload session not found' });
  }

  if (session.uploadedChunks !== session.totalChunks) {
    return res.status(400).json({ 
      error: 'Incomplete upload',
      uploaded: session.uploadedChunks,
      total: session.totalChunks
    });
  }

  try {
    if (session.completing || session.bytes !== session.fileSize) return res.sendStatus(400);
    session.completing = true;
    const tempPath = await assembleUpload(session);

    // Use versioning system to handle the file
    const { versionInfo, metadata } = await createNewVersion(
      req,
      session.environmentName || 'default',
      session.fileName,
      session.fileSize,
      tempPath
    );

    // Clean up temporary file
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }

    // Clean up chunk files after successful write
    for (let i = 0; i < session.totalChunks; i++) {
      const chunkPath = session.chunks.get(i);
      if (chunkPath && fs.existsSync(chunkPath)) {
        fs.unlinkSync(chunkPath);
      }
    }
    
    // Clean up session
    uploadSessions.delete(uploadId);
    
    // Emit to both the environment room and broadcast to all (for better compatibility)
    io.to(session.environmentName || 'default').emit('fileUpdate');
    res.json({ 
      success: true, 
      fileName: session.fileName,
      versionInfo,
      totalVersions: metadata.versions.length
    });
    
  } catch (error) {
    console.error('Error combining chunks:', error);
    
    // Clean up failed upload
    session.chunks.forEach(chunkPath => {
      if (fs.existsSync(chunkPath)) {
        fs.unlinkSync(chunkPath);
      }
    });
    uploadSessions.delete(uploadId);
    
    return uploadFailure(res, error);
  }
});

app.get('/:environment/upload/status/:uploadId', (req, res) => {
  const { uploadId } = req.params;
  const session = uploadSessions.get(uploadId);
  
  if (!session) {
    return res.status(404).json({ error: 'Upload session not found' });
  }

  res.json({
    fileName: session.originalFileName,
    uploadedChunks: session.uploadedChunks,
    totalChunks: session.totalChunks,
    progress: (session.uploadedChunks / session.totalChunks) * 100
  });
});

// Backward compatibility for upload status
app.get('/upload/status/:uploadId', (req, res) => {
  const { uploadId } = req.params;
  const session = uploadSessions.get(uploadId);
  
  if (!session) {
    return res.status(404).json({ error: 'Upload session not found' });
  }

  res.json({
    fileName: session.originalFileName,
    uploadedChunks: session.uploadedChunks,
    totalChunks: session.totalChunks,
    progress: (session.uploadedChunks / session.totalChunks) * 100
  });
});

app.delete('/:environment/upload/cancel/:uploadId', (req, res) => {
  const { uploadId } = req.params;
  const session = uploadSessions.get(uploadId);
  
  if (!session) {
    return res.status(404).json({ error: 'Upload session not found' });
  }

  console.log(`Canceling upload session: ${uploadId} for file: ${session.originalFileName}`);
  
  // Mark session for delayed cleanup (30 seconds)
  session.canceledAt = new Date();
  session.status = 'canceled';
  
  res.json({ success: true, message: 'Upload session marked for cancellation' });
});

// Backward compatibility for upload cancel
app.delete('/upload/cancel/:uploadId', (req, res) => {
  const { uploadId } = req.params;
  const session = uploadSessions.get(uploadId);
  
  if (!session) {
    return res.status(404).json({ error: 'Upload session not found' });
  }

  console.log(`Canceling upload session: ${uploadId} for file: ${session.originalFileName}`);
  
  // Mark session for delayed cleanup (30 seconds)
  session.canceledAt = new Date();
  session.status = 'canceled';
  
  res.json({ success: true, message: 'Upload session marked for cancellation' });
});

// Manual cleanup endpoint for debugging with environment support
app.post('/:environment/upload/cleanup', (req, res) => {
  console.log('Manual cleanup triggered');
  
  const beforeCount = uploadSessions.size;
  
  // Get temp files count before cleanup
  let tempFilesBefore = 0;
  try {
    tempFilesBefore = fs.readdirSync(tempDir).length;
  } catch (error) {
    console.error('Error reading temp directory:', error);
  }
  
  // Run cleanup
  cleanupUploadSessions();
  
  const afterCount = uploadSessions.size;
  
  // Get temp files count after cleanup
  let tempFilesAfter = 0;
  try {
    tempFilesAfter = fs.readdirSync(tempDir).length;
  } catch (error) {
    console.error('Error reading temp directory:', error);
  }
  
  const result = {
    sessionsCleanedUp: beforeCount - afterCount,
    activeSessions: afterCount,
    tempFilesCleanedUp: tempFilesBefore - tempFilesAfter,
    remainingTempFiles: tempFilesAfter
  };
  
  console.log('Manual cleanup result:', result);
  res.json(result);
});

// Backward compatibility for cleanup
app.post('/upload/cleanup', (req, res) => {
  console.log('Manual cleanup triggered');
  
  const beforeCount = uploadSessions.size;
  
  // Get temp files count before cleanup
  let tempFilesBefore = 0;
  try {
    tempFilesBefore = fs.readdirSync(tempDir).length;
  } catch (error) {
    console.error('Error reading temp directory:', error);
  }
  
  // Run cleanup
  cleanupUploadSessions();
  
  const afterCount = uploadSessions.size;
  
  // Get temp files count after cleanup
  let tempFilesAfter = 0;
  try {
    tempFilesAfter = fs.readdirSync(tempDir).length;
  } catch (error) {
    console.error('Error reading temp directory:', error);
  }
  
  const result = {
    sessionsCleanedUp: beforeCount - afterCount,
    activeSessions: afterCount,
    tempFilesCleanedUp: tempFilesBefore - tempFilesAfter,
    remainingTempFiles: tempFilesAfter
  };
  
  console.log('Manual cleanup result:', result);
  res.json(result);
});

// Backward compatibility for paste-image endpoint (root level)
app.post('/paste-image', async (req, res) => {
  console.log('Paste image request received:', {
    hasBody: !!req.body,
    hasImageData: !!(req.body && req.body.imageData),
    contentType: req.headers['content-type'],
    bodySize: req.body ? JSON.stringify(req.body).length : 0
  });

  if (!req.body || !req.body.imageData) {
    console.error('No image data provided in request');
    return res.status(400).json({ error: 'No image data provided' });
  }
  
  try {
    // Parse base64 image data (format: data:image/png;base64,...)
    const matches = req.body.imageData.match(/^data:image\/([a-zA-Z]+);base64,(.+)$/);
    if (!matches) {
      console.error('Invalid image data format');
      return res.status(400).json({ error: 'Invalid image data format' });
    }
    
    const imageType = matches[1];
    const imageBuffer = Buffer.from(matches[2], 'base64');
    
    console.log(`Processing ${imageType} image, size: ${imageBuffer.length} bytes`);
    
    // Generate original filename for pasted image
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `pasted-image-${timestamp}.${imageType}`;
    
    // Create temporary file
    const tempPath = path.join(tempDir, uuidv4() + '.tmp');
    fs.writeFileSync(tempPath, imageBuffer);
    
    // Use versioning system to handle the file
    const { versionInfo, metadata } = await createNewVersion(
      req,
      'default',
      filename,
      imageBuffer.length,
      tempPath
    );
    
    // Clean up temporary file
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
    
    console.log(`Image saved successfully as: ${filename} (version ${metadata.versions.length})`);
    
    // Emit file update to all clients
    io.to('default').emit('fileUpdate');
    
    res.json({ 
      success: true, 
      filename: filename,
      versionInfo,
      totalVersions: metadata.versions.length,
      message: `Image pasted successfully (version ${metadata.versions.length})` 
    });
    
  } catch (error) {
    console.error('Error handling pasted image:', error);
    return uploadFailure(res, error);
  }
});

// New endpoint to handle clipboard image paste for environments
app.post('/:environment/paste-image', async (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  
  console.log('Environment paste image request received:', {
    environment: sanitizedEnv,
    hasBody: !!req.body,
    hasImageData: !!(req.body && req.body.imageData),
    contentType: req.headers['content-type']
  });
  
  if (!req.body || !req.body.imageData) {
    return res.status(400).json({ error: 'No image data provided' });
  }
  
  try {
    // Parse base64 image data (format: data:image/png;base64,...)
    const matches = req.body.imageData.match(/^data:image\/([a-zA-Z]+);base64,(.+)$/);
    if (!matches) {
      return res.status(400).json({ error: 'Invalid image data format' });
    }
    
    const imageType = matches[1];
    const imageBuffer = Buffer.from(matches[2], 'base64');
    
    // Generate original filename for pasted image
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `pasted-image-${timestamp}.${imageType}`;
    
    // Create temporary file
    const tempPath = path.join(tempDir, uuidv4() + '.tmp');
    fs.writeFileSync(tempPath, imageBuffer);
    
    // Use versioning system to handle the file
    const { versionInfo, metadata } = await createNewVersion(
      req,
      sanitizedEnv,
      filename,
      imageBuffer.length,
      tempPath
    );
    
    // Clean up temporary file
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
    
    // Emit file update to all clients in the environment
    io.to(sanitizedEnv).emit('fileUpdate');
    
    res.json({ 
      success: true, 
      filename: filename,
      versionInfo,
      totalVersions: metadata.versions.length,
      message: `Image pasted successfully (version ${metadata.versions.length})` 
    });
    
  } catch (error) {
    console.error('Error handling pasted image:', error);
    return uploadFailure(res, error);
  }
});

app.post('/:environment/upload', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const userAgent = req.headers['user-agent'] || '';

  uploadMiddlewareFor(req)(req, res, async (err) => {
    if (err) {
      return multipartFailure(req, res, err);
    }

    if (req.files.length === 0) {
      return res.status(400).send('No files uploaded' + '\n');
    }

    try {
      // Process each uploaded file with versioning
      const results = [];
      for (const file of req.files) {
        const originalFileName = sanitizeFilename(file.originalname);
        const { versionInfo, metadata } = await createNewVersion(
          req,
          sanitizedEnv,
          originalFileName,
          file.size,
          file.path
        );
        
        // Clean up temporary file
        if (fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
        
        results.push({
          originalFileName,
          versionInfo,
          totalVersions: metadata.versions.length
        });
      }

      // Emit to both the environment room and broadcast to all (for better compatibility)
      io.to(sanitizedEnv).emit('fileUpdate');
      
      if (req.headers['user-agent'] && (req.headers['user-agent'].includes('curl')) || userAgent.includes('wget')) {
        const message = req.files.length === 1 
          ? `Single file uploaded successfully: ${results[0].originalFileName} (version ${results[0].totalVersions})\n`
          : `Multiple files uploaded successfully: ${results.map(r => `${r.originalFileName} (v${r.totalVersions})`).join(', ')}\n`;
        return res.status(200).send(message);
      } else {
        const redirectPath = req.params.environment ? `/${req.params.environment}` : '/';
        return res.redirect(redirectPath);
      }
    } catch (error) {
      console.error('Error processing uploaded files:', error);
      for (const file of req.files) await fs.promises.rm(file.path, { force: true }).catch(() => {});
      return uploadFailure(res, error);
    }
  });
});

// Backward compatibility for root route
app.post('/upload', (req, res) => {
  const userAgent = req.headers['user-agent'] || '';

  uploadMiddlewareFor(req)(req, res, async (err) => {
    if (err) {
      return multipartFailure(req, res, err);
    }

    if (req.files.length === 0) {
      return res.status(400).send('No files uploaded' + '\n');
    }

    try {
      // Process each uploaded file with versioning
      const results = [];
      for (const file of req.files) {
        const originalFileName = sanitizeFilename(file.originalname);
        const { versionInfo, metadata } = await createNewVersion(
          req,
          'default',
          originalFileName,
          file.size,
          file.path
        );
        
        // Clean up temporary file
        if (fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
        
        results.push({
          originalFileName,
          versionInfo,
          totalVersions: metadata.versions.length
        });
      }

      // Emit to both the default room and broadcast to all (for better compatibility)
      io.to('default').emit('fileUpdate');
      
      if (req.headers['user-agent'] && (req.headers['user-agent'].includes('curl')) || userAgent.includes('wget')) {
        const message = req.files.length === 1 
          ? `Single file uploaded successfully: ${results[0].originalFileName} (version ${results[0].totalVersions})\n`
          : `Multiple files uploaded successfully: ${results.map(r => `${r.originalFileName} (v${r.totalVersions})`).join(', ')}\n`;
        return res.status(200).send(message);
      } else {
        return res.redirect('/');
      }
    } catch (error) {
      console.error('Error processing uploaded files:', error);
      for (const file of req.files) await fs.promises.rm(file.path, { force: true }).catch(() => {});
      return uploadFailure(res, error);
    }
  });
});


app.delete('/:environment/files/:filename', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const filename = sanitizeFilename(req.params.filename);

  try {
    // Delete all versions of the file
    const metadata = readFileMetadata(sanitizedEnv, filename);
    if (metadata.versions.length === 0) {
      return res.status(404).send('File not found\n');
    }
    
    // Delete all versions
    for (const version of [...metadata.versions]) {
      deleteFileVersion(sanitizedEnv, filename, version.versionId);
    }

    if (s3.enabled) {
      s3.deleteFile(sanitizedEnv, filename).catch((error) =>
        console.error('[s3] Cannot delete mirrored file:', error.message)
      );
    }
    
    io.to(sanitizedEnv).emit('fileUpdate');
    res.status(200).send('File deleted successfully (all versions removed)\n');
    
    cleanupOrphanedVersionFolders(sanitizedEnv);
    // Clean up empty environment after file deletion
    setTimeout(() => cleanupEmptyEnvironment(sanitizedEnv), 1000);
  } catch (error) {
    console.error('Error deleting file:', error);
    res.status(500).send('Error deleting file: ' + error.message + '\n');
  }
});

// Backward compatibility for root route
app.delete('/files/:filename', (req, res) => {
  const filename = sanitizeFilename(req.params.filename);

  try {
    // Delete all versions of the file
    const metadata = readFileMetadata('default', filename);
    if (metadata.versions.length === 0) {
      return res.status(404).send('File not found\n');
    }
    
    // Delete all versions
    for (const version of [...metadata.versions]) {
      deleteFileVersion('default', filename, version.versionId);
    }

    if (s3.enabled) {
      s3.deleteFile('default', filename).catch((error) =>
        console.error('[s3] Cannot delete mirrored file:', error.message)
      );
    }
    
    io.to('default').emit('fileUpdate');
    res.status(200).send('File deleted successfully (all versions removed)\n');
    
    cleanupOrphanedVersionFolders('default');
    // Note: Don't cleanup default environment automatically
  } catch (error) {
    console.error('Error deleting file:', error);
    res.status(500).send('Error deleting file: ' + error.message + '\n');
  }
});

// Version management API endpoints
// Get all versions of a specific file
app.get('/:environment/files/:filename/versions', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const filename = sanitizeFilename(req.params.filename);
  
  try {
    const metadata = readFileMetadata(sanitizedEnv, filename);
    
    if (metadata.versions.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    res.json({
      originalFileName: filename,
      currentVersion: metadata.currentVersion,
      totalVersions: metadata.versions.length,
      versions: metadata.versions
    });
  } catch (error) {
    console.error('Error getting file versions:', error);
    res.status(500).json({ error: 'Failed to get file versions' });
  }
});

// Backward compatibility for versions endpoint
app.get('/files/:filename/versions', (req, res) => {
  const filename = sanitizeFilename(req.params.filename);
  
  try {
    const metadata = readFileMetadata('default', filename);
    
    if (metadata.versions.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    res.json({
      originalFileName: filename,
      currentVersion: metadata.currentVersion,
      totalVersions: metadata.versions.length,
      versions: metadata.versions
    });
  } catch (error) {
    console.error('Error getting file versions:', error);
    res.status(500).json({ error: 'Failed to get file versions' });
  }
});

// Promote a specific version to be the current version
app.put('/:environment/files/:filename/versions/:versionId/promote', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const filename = sanitizeFilename(req.params.filename);
  const versionId = req.params.versionId;
  
  try {
    const metadata = readFileMetadata(sanitizedEnv, filename);
    const version = metadata.versions.find(v => v.versionId === versionId);
    
    if (!version) {
      return res.status(404).json({ error: 'Version not found' });
    }
    
    // If it's already the current version, nothing to do
    if (version.versionId === metadata.currentVersion?.versionId) {
      return res.json({ 
        success: true, 
        message: 'Version is already current',
        currentVersion: metadata.currentVersion
      });
    }
    
    // Get paths
    const currentFilePath = path.join(getEnvironmentUploadsDir(sanitizedEnv, false), filename);
    const versionsDir = getFileVersionsDir(sanitizedEnv, filename);
    
    // Ensure versions directory exists
    if (!fs.existsSync(versionsDir)) {
      fs.mkdirSync(versionsDir, { recursive: true });
    }
    
    // Get the target version file path
    const targetVersionPath = path.join(versionsDir, version.fileName);
    
    if (!fs.existsSync(targetVersionPath)) {
      return res.status(404).json({ error: 'Version file not found' });
    }
    
    // Save current version to versions directory before replacing it
    if (metadata.currentVersion && fs.existsSync(currentFilePath)) {
      const currentVersionPath = path.join(versionsDir, metadata.currentVersion.fileName);
      fs.copyFileSync(currentFilePath, currentVersionPath);
    }
    
    // Copy the target version to current location
    fs.copyFileSync(targetVersionPath, currentFilePath);
    
    // Update metadata
    metadata.currentVersion = version;
    writeFileMetadata(sanitizedEnv, filename, metadata);
    
    // Emit update
    io.to(sanitizedEnv).emit('fileUpdate');
    
    res.json({
      success: true,
      message: 'Version promoted to current',
      currentVersion: metadata.currentVersion
    });
    
  } catch (error) {
    console.error('Error promoting version:', error);
    res.status(500).json({ error: 'Failed to promote version: ' + error.message });
  }
});

// Backward compatibility for promote endpoint
app.put('/files/:filename/versions/:versionId/promote', (req, res) => {
  const filename = sanitizeFilename(req.params.filename);
  const versionId = req.params.versionId;
  
  try {
    const metadata = readFileMetadata('default', filename);
    const version = metadata.versions.find(v => v.versionId === versionId);
    
    if (!version) {
      return res.status(404).json({ error: 'Version not found' });
    }
    
    // If it's already the current version, nothing to do
    if (version.versionId === metadata.currentVersion?.versionId) {
      return res.json({ 
        success: true, 
        message: 'Version is already current',
        currentVersion: metadata.currentVersion
      });
    }
    
    // Get paths
    const currentFilePath = path.join(getEnvironmentUploadsDir('default', false), filename);
    const versionsDir = getFileVersionsDir('default', filename);
    
    // Ensure versions directory exists
    if (!fs.existsSync(versionsDir)) {
      fs.mkdirSync(versionsDir, { recursive: true });
    }
    
    // Get the target version file path
    const targetVersionPath = path.join(versionsDir, version.fileName);
    
    if (!fs.existsSync(targetVersionPath)) {
      return res.status(404).json({ error: 'Version file not found' });
    }
    
    // Save current version to versions directory before replacing it
    if (metadata.currentVersion && fs.existsSync(currentFilePath)) {
      const currentVersionPath = path.join(versionsDir, metadata.currentVersion.fileName);
      fs.copyFileSync(currentFilePath, currentVersionPath);
    }
    
    // Copy the target version to current location
    fs.copyFileSync(targetVersionPath, currentFilePath);
    
    // Update metadata
    metadata.currentVersion = version;
    writeFileMetadata('default', filename, metadata);
    
    // Emit update
    io.to('default').emit('fileUpdate');
    
    res.json({
      success: true,
      message: 'Version promoted to current',
      currentVersion: metadata.currentVersion
    });
    
  } catch (error) {
    console.error('Error promoting version:', error);
    res.status(500).json({ error: 'Failed to promote version: ' + error.message });
  }
});

// Delete a specific version
app.delete('/:environment/files/:filename/versions/:versionId', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const filename = sanitizeFilename(req.params.filename);
  const versionId = req.params.versionId;
  
  try {
    const metadata = readFileMetadata(sanitizedEnv, filename);
    const version = metadata.versions.find(v => v.versionId === versionId);
    
    if (!version) {
      return res.status(404).json({ error: 'Version not found' });
    }
    
    // Cannot delete if it's the only version
    if (metadata.versions.length === 1) {
      return res.status(400).json({ error: 'Cannot delete the only version' });
    }
    
    // Cannot delete current version
    if (version.versionId === metadata.currentVersion?.versionId) {
      return res.status(400).json({ error: 'Cannot delete current version' });
    }
    
    const versionPath = getFileVersionPath(sanitizedEnv, filename, versionId);
    
    if (fs.existsSync(versionPath)) {
      fs.unlinkSync(versionPath);
    }
    
    // Update metadata - remove the version
    metadata.versions = metadata.versions.filter(v => v.versionId !== versionId);
    writeFileMetadata(sanitizedEnv, filename, metadata);
    
    // Emit update
    io.to(sanitizedEnv).emit('fileUpdate');
    
    res.json({
      success: true,
      message: 'Version deleted',
      totalVersions: metadata.versions.length
    });
    
  } catch (error) {
    console.error('Error deleting version:', error);
    res.status(500).json({ error: 'Failed to delete version: ' + error.message });
  }
});

// Backward compatibility for delete endpoint
app.delete('/files/:filename/versions/:versionId', (req, res) => {
  const filename = sanitizeFilename(req.params.filename);
  const versionId = req.params.versionId;
  
  try {
    const metadata = readFileMetadata('default', filename);
    const version = metadata.versions.find(v => v.versionId === versionId);
    
    if (!version) {
      return res.status(404).json({ error: 'Version not found' });
    }
    
    // Cannot delete if it's the only version
    if (metadata.versions.length === 1) {
      return res.status(400).json({ error: 'Cannot delete the only version' });
    }
    
    // Cannot delete current version
    if (version.versionId === metadata.currentVersion?.versionId) {
      return res.status(400).json({ error: 'Cannot delete current version' });
    }
    
    const versionPath = getFileVersionPath('default', filename, versionId);
    
    if (fs.existsSync(versionPath)) {
      fs.unlinkSync(versionPath);
    }
    
    // Update metadata - remove the version
    metadata.versions = metadata.versions.filter(v => v.versionId !== versionId);
    writeFileMetadata('default', filename, metadata);
    
    // Emit update
    io.to('default').emit('fileUpdate');
    
    res.json({
      success: true,
      message: 'Version deleted',
      totalVersions: metadata.versions.length
    });
    
  } catch (error) {
    console.error('Error deleting version:', error);
    res.status(500).json({ error: 'Failed to delete version: ' + error.message });
  }
});

// End of version management API endpoints

// ============================================================================
// GENERIC/CATCH-ALL ROUTES - MUST BE LAST (after all specific routes)
// ============================================================================


// ---------------------------------------------------------------------------
// Live editor tabs: one environment can hold several named text tabs.
// ---------------------------------------------------------------------------
function tabEnvironment(req) {
  return auth.normalizeEnvironment(sanitizeFilename(req.params.environment || 'default'));
}

app.get(['/tabs', '/:environment/tabs'], (req, res) => {
  const environment = tabEnvironment(req);
  const access = accessFor(environment, req);
  if (!access.canRead) {
    return res.status(403).json({ error: 'Không có quyền truy cập môi trường này.' });
  }
  res.json({ tabs: textStore.listTabs(environment) });
});

app.post(['/tabs', '/:environment/tabs'], (req, res) => {
  const environment = tabEnvironment(req);
  const access = accessFor(environment, req);
  if (!access.canWrite) {
    return res.status(403).json({ error: 'Bạn chỉ có quyền xem môi trường này.' });
  }
  try {
    const tab = textStore.createTab(environment, req.body?.name);
    io.to(environment).emit('tabsUpdate', { tabs: textStore.listTabs(environment) });
    res.json({ ok: true, tab });
  } catch (error) {
    res.status(error.code === 'TOO_MANY_TABS' ? 409 : 400).json({ error: error.message });
  }
});

app.post(['/tabs/:tabId/rename', '/:environment/tabs/:tabId/rename'], (req, res) => {
  const environment = tabEnvironment(req);
  const access = accessFor(environment, req);
  if (!access.canWrite) {
    return res.status(403).json({ error: 'Bạn chỉ có quyền xem môi trường này.' });
  }
  try {
    const tab = textStore.renameTab(
      environment,
      textStore.safeTabId(req.params.tabId),
      req.body?.name
    );
    io.to(environment).emit('tabsUpdate', { tabs: textStore.listTabs(environment) });
    res.json({ ok: true, tab });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post(['/tabs/:tabId/delete', '/:environment/tabs/:tabId/delete'], (req, res) => {
  const environment = tabEnvironment(req);
  const access = accessFor(environment, req);
  if (!access.canWrite) {
    return res.status(403).json({ error: 'Bạn chỉ có quyền xem môi trường này.' });
  }
  try {
    const tabs = textStore.deleteTab(environment, textStore.safeTabId(req.params.tabId));
    io.to(environment).emit('tabsUpdate', { tabs });
    res.json({ ok: true, tabs });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Create a fresh, collision-free workspace and give it to the signed-in user.
function createFreshEnvironment(ownerId) {
  const name = auth.newShortCode();
  auth.ensureEnvironment(name, ownerId || undefined, { preserveCase: true });
  return name;
}

// Dynamic route handler for environments (GET)
app.get('/:environment?', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';

  const userAgent = req.headers['user-agent'] || '';
  if (
    userAgent.includes('curl') ||
    userAgent.includes('wget') ||
    userAgent.includes('PowerShell') ||
    req.query.textonly
  ) {
    res.send(getSharedText(sanitizedEnv, textStore.safeTabId(req.query.tab) || textStore.DEFAULT_TAB_ID) + '\n');
    return;
  }

  // The homepage is the Next.js landing page (anonymous visitors) or the
  // signed-in dashboard with recent boards.
  servePage(req, res);
});

// POST endpoint for text updates (new API)
app.post('/:environment?', (req, res) => {
  const environmentName = req.params.environment || 'default';
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  
  // Handle text content
  let newText = '';
  if (typeof req.body === 'string') {
    newText = req.body;
  } else if (req.body && typeof req.body === 'object') {
    const entries = Object.entries(req.body);
    if (entries.length > 0) {
      const [key, value] = entries[0];
      newText = typeof key === 'string' ? key : '';
    }
  }

  const requestedTab = textStore.safeTabId(req.query.tab) || textStore.DEFAULT_TAB_ID;
  const activeTab = textStore.hasTab(sanitizedEnv, requestedTab)
    ? requestedTab
    : textStore.listTabs(sanitizedEnv)[0].id;

  writeSharedTextToFile(sanitizedEnv, newText, activeTab);
  // Emit only to this tab's room: never leak text across tabs or environments.
  io.to(`${sanitizedEnv}::${activeTab}`).emit('textUpdate', { tab: activeTab, text: newText });
  res.status(200).send('Text updated successfully\n');
});

// PUT endpoint for file uploads (curl -T option)
// curl -T sends: PUT /<filename> or PUT /<environment>/<filename>
app.put('/:pathSegment/:filename?', (req, res) => {
  let environmentName = 'default';
  let fileName = null;
  
  // Determine if pathSegment is environment or filename
  if (req.params.filename) {
    // Two segments: /:environment/:filename
    environmentName = req.params.pathSegment;
    fileName = req.params.filename;
  } else {
    // One segment: /:filename (default environment)
    fileName = req.params.pathSegment;
  }
  
  const sanitizedEnv = sanitizeFilename(environmentName) || 'default';
  const sanitizedFileName = sanitizeFilename(fileName);
  
  if (!sanitizedFileName) {
    return res.status(400).send('Invalid filename\n');
  }
  
  // Create a temporary file to store the upload
  const tempFileName = uuidv4() + '.tmp';
  const tempFilePath = path.join(tempDir, tempFileName);
  try { validateUpload(req, sanitizedFileName, 0); }
  catch (error) { return uploadFailure(res, error); }
  const writeStream = fs.createWriteStream(tempFilePath, { flags: 'wx', mode: 0o600 });
  writeStream.on('error', () => {
    fs.rm(tempFilePath, { force: true }, () => {});
    if (!res.headersSent) res.sendStatus(500);
  });
  
  let fileSize = 0;
  
  req.on('data', (chunk) => {
    fileSize += chunk.length;
    if (writeStream.destroyed) return;
    if (fileSize > uploadMB(req) * 1024 * 1024) {
      writeStream.destroy();
      writeStream.once('close', () => fs.rm(tempFilePath, { force: true }, () => {}));
      return uploadFailure(res, sizeError(req));
    }
    if (!writeStream.write(chunk)) {
      req.pause();
      writeStream.once('drain', () => req.resume());
    }
  });
  
  req.on('end', () => {
    if (writeStream.destroyed || res.headersSent) return;
    writeStream.end(async (writeError) => {
      if (writeError || res.headersSent) return;
      try {
        // Create new version of the file
        const result = await createNewVersion(req, sanitizedEnv, sanitizedFileName, fileSize, tempFilePath);
        
        // Clean up temp file
        fs.unlinkSync(tempFilePath);
        
        // Emit socket event for real-time update to the specific environment room AND globally
        io.to(sanitizedEnv).emit('fileUpdate');
        
        res.status(201).send(`File uploaded successfully: ${sanitizedFileName}\n`);
      } catch (error) {
        console.error('Error processing uploaded file:', error);
        // Clean up temp file on error
        if (fs.existsSync(tempFilePath)) {
          fs.unlinkSync(tempFilePath);
        }
        return uploadFailure(res, error);
      }
    });
  });
  
  req.on('error', (error) => {
    console.error('Error receiving file:', error);
    writeStream.end();
    if (fs.existsSync(tempFilePath)) {
      fs.unlinkSync(tempFilePath);
    }
    res.status(500).send('Error receiving file\n');
  });
});

// ============================================================================
// END OF ROUTES - Socket.IO and server startup below
// ============================================================================

io.use((socket, next) => {
  if (!authEnabled) {
    socket.user = null;
    socket.shareGrants = {};
    socket.guestGrants = {};
    return next();
  }
  const cookies = parseCookies((socket.handshake.headers && socket.handshake.headers.cookie) || '');
  const user = auth.verifySession(cookies[SESSION_COOKIE]);
  const shareGrants = auth.readShareGrants(cookies[SHARE_COOKIE]);
  const guestGrants = {
    ...auth.readGuestGrants(cookies[GUEST_COOKIE] || ''),
    ...auth.readGuestGrants(
      (socket.handshake.auth && socket.handshake.auth.guestToken) || ''
    ),
  };
  // Share-link and "use now" guests have no account but still need live text
  // for the workspace they opened; resolveAccess validates every grant.
  if (
    !user &&
    Object.keys(shareGrants).length === 0 &&
    Object.keys(guestGrants).length === 0
  ) {
    return next(new Error('unauthorized'));
  }
  socket.user = user;
  socket.shareGrants = shareGrants;
  socket.guestGrants = guestGrants;
  next();
});

io.on('connection', (socket) => {
  // Start with no environment - will be set when client calls joinEnvironment
  let currentEnvironment = null;
  let currentTab = textStore.DEFAULT_TAB_ID;
  let currentTabRoom = null;

  const accessFor = (env) =>
    auth.resolveAccess(env, socket.user, socket.shareGrants, socket.guestGrants);
  const deny = (env, message) => socket.emit('accessDenied', { environment: env, message });

  socket.on('joinEnvironment', (payload) => {
    const info = typeof payload === 'string' ? { environment: payload } : payload || {};
    const sanitizedEnv = auth.normalizeEnvironment(sanitizeFilename(info.environment));

    // If already in an environment, leave it first
    if (currentEnvironment !== null) {
      socket.leave(currentEnvironment);
      if (currentTabRoom) socket.leave(currentTabRoom);
      currentEnvironment = null;
      currentTabRoom = null;
    }

    const access = accessFor(sanitizedEnv);
    if (!access.canRead) {
      deny(sanitizedEnv, 'Bạn không có quyền truy cập môi trường này.');
      return;
    }

    const tabs = textStore.listTabs(sanitizedEnv);
    const requestedTab = textStore.safeTabId(info.tab);
    const activeTab = tabs.some((tab) => tab.id === requestedTab)
      ? requestedTab
      : tabs[0].id;

    // Join the environment room for file events and a per-tab room for text.
    socket.join(sanitizedEnv);
    currentEnvironment = sanitizedEnv;
    currentTabRoom = `${sanitizedEnv}::${activeTab}`;
    currentTab = activeTab;
    socket.join(currentTabRoom);

    socket.emit('accessInfo', {
      environment: sanitizedEnv,
      role: access.role,
      canEdit: access.canWrite,
      canManage: access.canManage,
      source: access.source,
      tabs,
      activeTab,
    });

    // Emit the text for the active tab only
    socket.emit('textUpdate', {
      tab: activeTab,
      text: getSharedText(sanitizedEnv, activeTab),
    });
  });

  socket.on('textChange', (payload) => {
    // Ensure client has joined an environment before processing
    if (currentEnvironment === null) return;
    const access = accessFor(currentEnvironment);
    if (!access.canWrite) {
      deny(currentEnvironment, 'Bạn chỉ có quyền xem môi trường này.');
      return;
    }
    const tab = textStore.safeTabId(
      payload && typeof payload === 'object' ? payload.tab : currentTab
    );
    const activeTab = textStore.hasTab(currentEnvironment, tab) ? tab : currentTab;
    const text = payload && typeof payload === 'object' ? payload.text : payload;
    writeSharedTextToFile(currentEnvironment, String(text ?? ''), activeTab);
    socket.broadcast
      .to(`${currentEnvironment}::${activeTab}`)
      .emit('textUpdate', { tab: activeTab, text: String(text ?? '') });
  });

  socket.on('fileUpdate', () => {
    // Ensure client has joined an environment before processing
    if (currentEnvironment !== null && accessFor(currentEnvironment).canRead) {
      const envUploadsDir = getEnvironmentUploadsDir(currentEnvironment, false);
      if (fs.existsSync(envUploadsDir)) {
        fs.readdir(envUploadsDir, (err, files) => {
          if (err) {
            console.error('Error reading environment files:', err);
            files = [];
          }
          io.to(currentEnvironment).emit('fileList', files);
          // Also emit a general fileUpdate for better compatibility
          io.to(currentEnvironment).emit('fileUpdate');
        });
      } else {
        // Directory doesn't exist, emit empty file list
        io.to(currentEnvironment).emit('fileList', []);
        // Also emit a general fileUpdate for better compatibility
        io.to(currentEnvironment).emit('fileUpdate');
      }
    }
  });
});

const getLocalIPAddress = () => {
  const interfaces = os.networkInterfaces();
  for (const iface of Object.values(interfaces)) {
    for (const { family, address, internal } of iface) {
      if (family === 'IPv4' && !internal) {
        return address;
      }
    }
  }
  return 'localhost';
};

// Enhanced cleanup for expired and canceled upload sessions
function cleanupUploadSessions() {
  const now = new Date();
  const toCleanup = [];
  
  uploadSessions.forEach((session, uploadId) => {
    const age = now - session.createdAt;
    const maxAge = 30 * 60 * 1000; // 30 minutes
    
    let shouldCleanup = false;
    let reason = '';
    
    // Check if session is expired
    if (age > maxAge) {
      shouldCleanup = true;
      reason = 'expired';
    }
    
    // Check if session was canceled and enough time has passed
    if (session.status === 'canceled' && session.canceledAt) {
      shouldCleanup = true;
      reason = 'canceled';
    }
    
    // Check for stale sessions (no activity for 2 minutes) - much more aggressive
    const lastActivity = session.lastActivity || session.createdAt;
    const timeSinceActivity = now - lastActivity;
    const staleThreshold = 2 * 60 * 1000; // 2 minutes instead of 10
    
    if (timeSinceActivity > staleThreshold && session.status !== 'canceled') {
      shouldCleanup = true;
      reason = 'stale';
    }
    
    if (shouldCleanup) {
      toCleanup.push({ uploadId, session, reason });
    }
  });
  
  // Also clean up orphaned chunk files that don't belong to any active session
  cleanupOrphanedChunks();
  
  // Perform cleanup
  toCleanup.forEach(({ uploadId, session, reason }) => {
    console.log(`Cleaning up ${reason} upload session: ${uploadId} (${session.originalFileName})`);
    
    // Clean up chunk files
    let cleanedChunks = 0;
    session.chunks.forEach(chunkPath => {
      try {
        if (fs.existsSync(chunkPath)) {
          fs.unlinkSync(chunkPath);
          cleanedChunks++;
        }
      } catch (error) {
        console.error(`Error deleting chunk file ${chunkPath}:`, error.message);
      }
    });
    
    if (cleanedChunks > 0) {
      console.log(`  → Cleaned up ${cleanedChunks} chunk files`);
    }
    
    uploadSessions.delete(uploadId);
  });
  
  if (toCleanup.length > 0) {
    console.log(`Cleanup completed: ${toCleanup.length} sessions processed`);
  }
}

// Function to clean up orphaned chunks that don't belong to any active session
function cleanupOrphanedChunks() {
  try {
    const tempFiles = fs.readdirSync(tempDir);
    const activeUploadIds = new Set(Array.from(uploadSessions.keys()));
    let orphanedCount = 0;
    
    tempFiles.forEach(file => {
      // Extract uploadId from chunk filename (format: uploadId_chunk_index)
      const uploadIdMatch = file.match(/^([^_]+)_chunk_\d+$/);
      
      if (uploadIdMatch) {
        const uploadId = uploadIdMatch[1];
        
        // If this chunk doesn't belong to any active session, it's orphaned
        if (!activeUploadIds.has(uploadId)) {
          const filePath = path.join(tempDir, file);
          try {
            fs.unlinkSync(filePath);
            orphanedCount++;
          } catch (error) {
            console.error(`Error deleting orphaned chunk ${file}:`, error.message);
          }
        }
      }
    });
    
    if (orphanedCount > 0) {
      console.log(`Cleaned up ${orphanedCount} orphaned chunk files`);
    }
  } catch (error) {
    console.error('Error during orphaned chunk cleanup:', error.message);
  }
}

// Run cleanup every 10 seconds for better responsiveness
setInterval(cleanupUploadSessions, 10 * 1000);

// Also run cleanup immediately to handle current orphaned files
setTimeout(cleanupUploadSessions, 1000);

// Periodic cleanup of empty environments (every 5 minutes)
const cleanupAllEmptyEnvironments = () => {
  // console.log('Running periodic cleanup of empty environments...');

  // Check uploads directory for empty environment folders
  if (fs.existsSync(uploadsDir)) {
    try {
      const environments = fs.readdirSync(uploadsDir);
      environments.forEach(env => {
        if (env === 'default') {
          cleanupOrphanedVersionFolders(env);
        } else {
          cleanupEmptyEnvironment(env);
        }
      });
    } catch (err) {
      console.error('Error during periodic environment cleanup:', err);
    }
  }
  
  // Check sharedText directory for empty text files
  if (fs.existsSync(sharedTextDir)) {
    try {
      const textFiles = fs.readdirSync(sharedTextDir);
      textFiles.forEach(file => {
        const envName = file.replace('.txt', '');
        if (envName !== 'default') { // Never cleanup default
          cleanupEmptyEnvironment(envName);
        }
      });
    } catch (err) {
      console.error('Error during periodic text cleanup:', err);
    }
  }
};

setInterval(cleanupAllEmptyEnvironments, 5 * 60 * 1000); // Run every 5 minutes

// Only listen when this file is executed directly (`node server.js`). Tests
// import the app and create their own ephemeral listener, which must not
// collide with a running development server on port 8088.
const isDirectRun = Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

async function runCreateAdmin() {
  const flag = args['create-admin'] ?? args.createAdmin;
  const username = String((typeof flag === 'string' ? flag : args.username) || '').trim();
  const password = String(args.password || args._[0] || '');
  const email = String(args.email || '').trim();
  const displayName = String(args['display-name'] || args.name || '').trim();

  if (!username || !password) {
    console.error('Usage: node server.js --create-admin <username> <password> [--email <email>] [--display-name <name>]');
    console.error('   or: node server.js --create-admin --username <username> --password <password>');
    process.exit(1);
  }

  if (productionRequiresMongo) {
    reportMissingMongo();
    process.exit(1);
  }

  await auth.init();
  if (auth.findUserByUsername(username)) {
    throw new Error(`Tài khoản "${username}" đã tồn tại.`);
  }

  const user = auth.createUser({ username, password, email, displayName, role: 'admin' });
  // The first administrator owns the default environment; if it already has
  // an owner this leaves that ownership unchanged.
  auth.ensureEnvironment('default', user.id);
  await auth.flush();

  console.log(`[admin] Created administrator "${user.username}".`);
  console.log(`[admin] Username: ${user.username}`);
  console.log(`[admin] Password: ${password}`);
  if (user.email) console.log(`[admin] Email: ${user.email}`);
  console.log('[admin] Open /login and change the password after the first sign-in.');
}

const wantsCreateAdmin = Boolean(args['create-admin'] || args.createAdmin);

if (isDirectRun && wantsCreateAdmin) {
  runCreateAdmin()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('[admin]', error.message);
      process.exit(1);
    });
} else if (isDirectRun) {
  (async () => {
    if (productionRequiresMongo) {
      reportMissingMongo();
      process.exit(1);
    }
    try {
      await auth.init();
    } catch (error) {
      console.error('Failed to initialise the database:', error.message);
      if (mongoUri) {
        console.error('Check MONGODB_URI, the Atlas Network Access allowlist (server public IP), and the cluster status.');
      } else {
        console.error('Check MONGODB_URI / MONGODB_DB or set ALLOW_JSON_STORAGE=true for local testing.');
      }
      process.exit(1);
    }
    await startNext();
    server.listen(port, host, () => {
      console.log(`AnySync v${APP_VERSION}`);
      console.log(`Server is running on http://${host}:${port}`);
      if (host === '0.0.0.0') {
        const localIP = getLocalIPAddress();
        console.log(`Access it using http://${localIP}:${port}`);
      }
      console.log(`Data directory: ${dataDir}`);
      const storage = auth.getStorageInfo();
      console.log(`Auth storage: ${storage.mode}${storage.database ? ` (${storage.database})` : ''}`);
    });
  })().catch((error) => {
    console.error('Failed to start the server:', error);
    process.exitCode = 1;
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    try {
      await auth.flush();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

// Anything not handled above (Next static assets, client-side routes) is
// delegated to Next. The Express guard already ran for protected paths.
app.use((req, res) => {
  if (!nextHandler) {
    res.status(503).type('text/plain').send('Next.js is not initialized yet.\n');
    return;
  }
  nextHandler(req, res);
});

export default app; // Export the app for testing
