# Section 22: File Storage & CDN Architecture

## 22.1 Overview

Trip Sync's file storage architecture provides secure, scalable, and performant storage for user-generated content including photos, videos, documents, and travel-related files. Built on Supabase Storage with CloudFlare CDN integration, it ensures global availability with optimized delivery.

## 22.2 Storage Technology Stack

### Core Technologies
```typescript
export const storageStack = {
  // Primary Storage
  storage: {
    provider: 'Supabase Storage',
    underlying: 'S3-compatible',
    features: [
      'Automatic image optimization',
      'On-the-fly transformations',
      'Resumable uploads',
      'Direct client uploads',
      'Signed URLs'
    ]
  },
  
  // CDN Configuration
  cdn: {
    provider: 'CloudFlare',
    features: [
      'Global edge network',
      'Automatic caching',
      'Image optimization',
      'WebP conversion',
      'DDoS protection'
    ]
  },
  
  // Media Processing
  processing: {
    images: 'Sharp + Supabase Transform',
    videos: 'FFmpeg + AWS MediaConvert',
    documents: 'LibreOffice + Gotenberg'
  },
  
  // Backup Strategy
  backup: {
    primary: 'Supabase automatic backups',
    secondary: 'AWS S3 cross-region replication',
    retention: '30 days point-in-time recovery'
  }
};
```

## 22.3 Storage Architecture

### Bucket Organization
```typescript
// Storage Bucket Structure
export const bucketStructure = {
  // Public buckets (CDN-enabled)
  public: {
    'avatars': {
      access: 'public-read',
      maxSize: '5MB',
      allowedTypes: ['image/*'],
      transformations: ['thumbnail', 'profile', 'cover']
    },
    'trip-covers': {
      access: 'public-read',
      maxSize: '10MB',
      allowedTypes: ['image/*'],
      transformations: ['hero', 'card', 'thumbnail']
    },
    'activity-images': {
      access: 'public-read',
      maxSize: '20MB',
      allowedTypes: ['image/*'],
      transformations: ['full', 'preview', 'thumbnail']
    }
  },
  
  // Private buckets (authenticated access)
  private: {
    'documents': {
      access: 'authenticated',
      maxSize: '50MB',
      allowedTypes: ['application/pdf', 'image/*', 'text/*'],
      encryption: 'AES-256'
    },
    'receipts': {
      access: 'authenticated',
      maxSize: '10MB',
      allowedTypes: ['image/*', 'application/pdf'],
      retention: '7 years'
    },
    'travel-docs': {
      access: 'authenticated',
      maxSize: '25MB',
      allowedTypes: ['application/pdf', 'image/*'],
      encryption: 'AES-256'
    },
    'chat-media': {
      access: 'authenticated',
      maxSize: '100MB',
      allowedTypes: ['image/*', 'video/*', 'audio/*'],
      expiry: '90 days'
    }
  },
  
  // Temporary storage
  temp: {
    'uploads': {
      access: 'authenticated',
      maxSize: '500MB',
      ttl: '24 hours',
      cleanup: 'automatic'
    },
    'exports': {
      access: 'authenticated',
      maxSize: '1GB',
      ttl: '7 days',
      cleanup: 'automatic'
    }
  }
};

// Storage Service Implementation
export class StorageService {
  private supabase: SupabaseClient;
  private cdn: CloudFlareClient;
  
  constructor() {
    this.supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!
    );
    this.cdn = new CloudFlareClient({
      accountId: process.env.CF_ACCOUNT_ID!,
      apiToken: process.env.CF_API_TOKEN!
    });
  }
  
  // File upload with processing
  async uploadFile(
    file: File,
    bucket: string,
    options: UploadOptions
  ): Promise<UploadResult> {
    // Validate file
    await this.validateFile(file, bucket);
    
    // Generate unique path
    const path = this.generatePath(file, options);
    
    // Check storage quota
    await this.checkQuota(options.userId, file.size);
    
    // Upload to Supabase
    const { data, error } = await this.supabase.storage
      .from(bucket)
      .upload(path, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type
      });
    
    if (error) throw error;
    
    // Process file based on type
    const processed = await this.processFile(file, path, bucket);
    
    // Generate CDN URLs
    const urls = await this.generateUrls(path, bucket, processed);
    
    // Update metadata
    await this.updateMetadata({
      path,
      bucket,
      userId: options.userId,
      metadata: {
        originalName: file.name,
        size: file.size,
        type: file.type,
        uploadedAt: new Date(),
        variants: processed.variants
      }
    });
    
    return {
      id: data.path,
      urls,
      metadata: processed.metadata
    };
  }
  
  // Generate optimized URLs
  private async generateUrls(
    path: string,
    bucket: string,
    processed: ProcessedFile
  ) {
    const baseUrl = `${process.env.SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
    
    const urls: FileUrls = {
      original: baseUrl,
      cdn: `https://cdn.tripsync.app/${bucket}/${path}`,
      variants: {}
    };
    
    // Add variant URLs
    for (const variant of processed.variants) {
      urls.variants[variant.name] = {
        url: `${baseUrl}?transform=${variant.transform}`,
        cdn: `https://cdn.tripsync.app/${bucket}/${path}?variant=${variant.name}`,
        dimensions: variant.dimensions
      };
    }
    
    // Generate signed URL if private
    if (this.isPrivateBucket(bucket)) {
      const { data } = await this.supabase.storage
        .from(bucket)
        .createSignedUrl(path, 3600); // 1 hour
      
      urls.signed = data?.signedUrl;
    }
    
    return urls;
  }
}
```

## 22.4 Image Processing Pipeline

### Image Optimization System
```typescript
// Image Processing Configuration
export class ImageProcessor {
  private sharp = require('sharp');
  
  // Image transformation presets
  private presets = {
    thumbnail: {
      width: 150,
      height: 150,
      fit: 'cover',
      quality: 80
    },
    preview: {
      width: 400,
      height: 300,
      fit: 'inside',
      quality: 85
    },
    card: {
      width: 600,
      height: 400,
      fit: 'cover',
      quality: 85
    },
    hero: {
      width: 1920,
      height: 1080,
      fit: 'cover',
      quality: 90
    },
    mobile: {
      width: 768,
      height: null,
      fit: 'inside',
      quality: 85
    }
  };
  
  async processImage(
    input: Buffer | string,
    transformations: string[]
  ): Promise<ProcessedImage> {
    const pipeline = sharp(input);
    const metadata = await pipeline.metadata();
    
    const variants: ImageVariant[] = [];
    
    for (const transform of transformations) {
      const preset = this.presets[transform];
      if (!preset) continue;
      
      const variant = await this.createVariant(
        input,
        transform,
        preset
      );
      variants.push(variant);
    }
    
    // Auto-generate WebP version
    const webp = await this.createWebP(input);
    variants.push(webp);
    
    // Generate blur placeholder
    const placeholder = await this.createPlaceholder(input);
    
    return {
      variants,
      metadata: {
        width: metadata.width,
        height: metadata.height,
        format: metadata.format,
        size: metadata.size,
        placeholder
      }
    };
  }
  
  private async createVariant(
    input: Buffer | string,
    name: string,
    options: TransformOptions
  ): Promise<ImageVariant> {
    const processed = await sharp(input)
      .resize(options.width, options.height, {
        fit: options.fit,
        withoutEnlargement: true
      })
      .jpeg({ quality: options.quality, progressive: true })
      .toBuffer();
    
    return {
      name,
      buffer: processed,
      dimensions: {
        width: options.width,
        height: options.height
      },
      size: processed.length
    };
  }
  
  private async createWebP(input: Buffer | string): Promise<ImageVariant> {
    const processed = await sharp(input)
      .webp({ quality: 85, effort: 4 })
      .toBuffer();
    
    const metadata = await sharp(processed).metadata();
    
    return {
      name: 'webp',
      buffer: processed,
      dimensions: {
        width: metadata.width!,
        height: metadata.height!
      },
      size: processed.length
    };
  }
  
  private async createPlaceholder(input: Buffer | string): Promise<string> {
    const placeholder = await sharp(input)
      .resize(20, 20, { fit: 'inside' })
      .blur(5)
      .toBuffer();
    
    return `data:image/jpeg;base64,${placeholder.toString('base64')}`;
  }
  
  // Smart cropping with face detection
  async smartCrop(
    input: Buffer | string,
    dimensions: Dimensions
  ): Promise<Buffer> {
    // Use face detection to find focal point
    const faces = await this.detectFaces(input);
    
    if (faces.length > 0) {
      // Crop around faces
      const region = this.calculateCropRegion(faces, dimensions);
      
      return sharp(input)
        .extract(region)
        .resize(dimensions.width, dimensions.height)
        .toBuffer();
    }
    
    // Fallback to entropy-based cropping
    return sharp(input)
      .resize(dimensions.width, dimensions.height, {
        fit: 'cover',
        position: 'entropy'
      })
      .toBuffer();
  }
}
```

## 22.5 Video Processing

### Video Processing Pipeline
```typescript
// Video Processing System
export class VideoProcessor {
  private ffmpeg = require('fluent-ffmpeg');
  
  async processVideo(
    input: string,
    options: VideoOptions
  ): Promise<ProcessedVideo> {
    const metadata = await this.getMetadata(input);
    
    // Generate variants
    const variants = await Promise.all([
      this.createVariant(input, 'low', {
        resolution: '480p',
        bitrate: '500k',
        codec: 'h264'
      }),
      this.createVariant(input, 'medium', {
        resolution: '720p',
        bitrate: '1500k',
        codec: 'h264'
      }),
      this.createVariant(input, 'high', {
        resolution: '1080p',
        bitrate: '3000k',
        codec: 'h264'
      })
    ]);
    
    // Generate thumbnail
    const thumbnail = await this.generateThumbnail(input);
    
    // Generate preview clip
    const preview = await this.generatePreview(input);
    
    // Create HLS stream for adaptive playback
    const hls = await this.createHLSStream(input);
    
    return {
      variants,
      thumbnail,
      preview,
      hls,
      metadata: {
        duration: metadata.duration,
        resolution: metadata.resolution,
        codec: metadata.codec,
        bitrate: metadata.bitrate,
        fps: metadata.fps
      }
    };
  }
  
  private createVariant(
    input: string,
    name: string,
    options: VariantOptions
  ): Promise<VideoVariant> {
    return new Promise((resolve, reject) => {
      const output = `${name}_${Date.now()}.mp4`;
      
      ffmpeg(input)
        .videoCodec(options.codec)
        .size(options.resolution)
        .videoBitrate(options.bitrate)
        .outputOptions([
          '-preset medium',
          '-movflags +faststart',
          '-pix_fmt yuv420p'
        ])
        .on('end', () => {
          resolve({
            name,
            path: output,
            resolution: options.resolution,
            bitrate: options.bitrate
          });
        })
        .on('error', reject)
        .save(output);
    });
  }
  
  private async createHLSStream(input: string): Promise<HLSStream> {
    const outputDir = `hls_${Date.now()}`;
    
    return new Promise((resolve, reject) => {
      ffmpeg(input)
        .outputOptions([
          '-codec: copy',
          '-start_number 0',
          '-hls_time 10',
          '-hls_list_size 0',
          '-f hls'
        ])
        .on('end', () => {
          resolve({
            playlist: `${outputDir}/playlist.m3u8`,
            segments: outputDir
          });
        })
        .on('error', reject)
        .save(`${outputDir}/playlist.m3u8`);
    });
  }
  
  private async generateThumbnail(input: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const output = `thumb_${Date.now()}.jpg`;
      
      ffmpeg(input)
        .screenshots({
          timestamps: ['10%'],
          filename: output,
          size: '320x240'
        })
        .on('end', () => resolve(output))
        .on('error', reject);
    });
  }
}
```

## 22.6 CDN Configuration

### CloudFlare CDN Setup
```typescript
// CDN Configuration
export const cdnConfig = {
  // CloudFlare Configuration
  cloudflare: {
    zones: {
      'cdn.tripsync.app': {
        plan: 'pro',
        features: [
          'Image Resizing',
          'Polish',
          'Mirage',
          'WebP',
          'Argo Smart Routing'
        ]
      }
    },
    
    // Page Rules
    pageRules: [
      {
        pattern: 'cdn.tripsync.app/avatars/*',
        settings: {
          cacheLevel: 'cache_everything',
          edgeCacheTtl: 86400, // 1 day
          browserCacheTtl: 3600 // 1 hour
        }
      },
      {
        pattern: 'cdn.tripsync.app/trip-covers/*',
        settings: {
          cacheLevel: 'cache_everything',
          edgeCacheTtl: 604800, // 7 days
          browserCacheTtl: 86400, // 1 day
          polish: 'lossless',
          mirage: 'on'
        }
      },
      {
        pattern: 'cdn.tripsync.app/documents/*',
        settings: {
          cacheLevel: 'no_cache',
          securityLevel: 'high',
          ssl: 'full_strict'
        }
      }
    ],
    
    // Transform Rules
    transformRules: {
      images: {
        format: 'auto', // WebP where supported
        quality: 85,
        metadata: 'none',
        sharpen: 1
      },
      resize: {
        fit: 'scale-down',
        width: { min: 10, max: 4096 },
        height: { min: 10, max: 4096 }
      }
    },
    
    // Workers for edge processing
    workers: {
      'image-optimizer': {
        routes: ['cdn.tripsync.app/images/*'],
        script: 'image-optimization-worker.js'
      },
      'auth-validator': {
        routes: ['cdn.tripsync.app/private/*'],
        script: 'auth-validation-worker.js'
      }
    }
  },
  
  // Cache Strategy
  caching: {
    strategy: 'Tiered Cache',
    levels: {
      edge: {
        ttl: 3600, // 1 hour
        locations: 'All CF locations'
      },
      regional: {
        ttl: 86400, // 1 day
        locations: 'Regional hubs'
      },
      origin: {
        ttl: 604800, // 7 days
        location: 'Supabase Storage'
      }
    },
    
    // Cache Keys
    cacheKeys: {
      customization: [
        'query_string',
        'header:Accept',
        'header:Accept-Language',
        'cookie:session_id'
      ]
    },
    
    // Purge Strategy
    purge: {
      method: 'tag-based',
      tags: ['user:{userId}', 'trip:{tripId}', 'type:{fileType}']
    }
  }
};

// CloudFlare Worker for Image Optimization
export const imageWorker = `
addEventListener('fetch', event => {
  event.respondWith(handleRequest(event.request))
})

async function handleRequest(request) {
  const url = new URL(request.url)
  const cache = caches.default
  
  // Parse image transformation parameters
  const options = {
    width: url.searchParams.get('w'),
    height: url.searchParams.get('h'),
    quality: url.searchParams.get('q') || 85,
    format: url.searchParams.get('f') || 'auto'
  }
  
  // Generate cache key
  const cacheKey = new Request(
    url.toString() + JSON.stringify(options),
    request
  )
  
  // Check cache
  let response = await cache.match(cacheKey)
  
  if (!response) {
    // Fetch and transform image
    response = await fetch(request, {
      cf: {
        image: {
          width: options.width,
          height: options.height,
          quality: options.quality,
          format: options.format
        }
      }
    })
    
    // Cache the response
    event.waitUntil(cache.put(cacheKey, response.clone()))
  }
  
  return response
}
`;
```

## 22.7 Direct Upload Strategy

### Client-Side Direct Upload
```typescript
// Direct Upload Implementation
export class DirectUploadService {
  // Generate presigned upload URL
  async getUploadUrl(
    bucket: string,
    fileName: string,
    userId: string
  ): Promise<UploadCredentials> {
    // Validate user quota
    const quota = await this.checkUserQuota(userId);
    if (quota.remaining < 0) {
      throw new Error('Storage quota exceeded');
    }
    
    // Generate unique path
    const path = `${userId}/${Date.now()}_${fileName}`;
    
    // Create signed upload URL
    const { data, error } = await this.supabase.storage
      .from(bucket)
      .createSignedUploadUrl(path);
    
    if (error) throw error;
    
    // Create upload session
    const session = await this.createUploadSession({
      userId,
      bucket,
      path,
      fileName,
      expiresAt: new Date(Date.now() + 3600000) // 1 hour
    });
    
    return {
      uploadUrl: data.signedUrl,
      sessionId: session.id,
      path,
      expiresAt: session.expiresAt,
      headers: {
        'x-upload-session': session.id
      }
    };
  }
  
  // Resumable upload for large files
  async initiateResumableUpload(
    file: FileMetadata,
    userId: string
  ): Promise<ResumableUpload> {
    const uploadId = generateUploadId();
    const chunkSize = 5 * 1024 * 1024; // 5MB chunks
    const totalChunks = Math.ceil(file.size / chunkSize);
    
    // Store upload metadata
    await this.storeUploadMetadata({
      uploadId,
      userId,
      fileName: file.name,
      fileSize: file.size,
      fileType: file.type,
      totalChunks,
      uploadedChunks: [],
      status: 'initiated',
      createdAt: new Date()
    });
    
    // Generate chunk upload URLs
    const chunkUrls = await Promise.all(
      Array.from({ length: totalChunks }, (_, i) => 
        this.generateChunkUrl(uploadId, i)
      )
    );
    
    return {
      uploadId,
      chunkSize,
      totalChunks,
      chunkUrls
    };
  }
  
  // Handle chunk upload completion
  async completeChunkUpload(
    uploadId: string,
    chunkIndex: number,
    etag: string
  ) {
    const metadata = await this.getUploadMetadata(uploadId);
    
    // Record chunk completion
    metadata.uploadedChunks.push({
      index: chunkIndex,
      etag,
      uploadedAt: new Date()
    });
    
    // Check if all chunks uploaded
    if (metadata.uploadedChunks.length === metadata.totalChunks) {
      // Combine chunks
      await this.combineChunks(uploadId, metadata);
      
      // Process combined file
      await this.processUploadedFile(uploadId);
      
      // Update status
      metadata.status = 'completed';
    }
    
    await this.updateUploadMetadata(uploadId, metadata);
    
    return {
      chunksUploaded: metadata.uploadedChunks.length,
      totalChunks: metadata.totalChunks,
      complete: metadata.status === 'completed'
    };
  }
}

// Client-side upload manager
export class ClientUploadManager {
  private uploads = new Map<string, Upload>();
  
  async uploadFile(
    file: File,
    options: UploadOptions
  ): Promise<void> {
    const upload = new Upload(file, options);
    this.uploads.set(upload.id, upload);
    
    try {
      // Request upload URL
      const credentials = await this.requestUploadUrl(file);
      
      // Perform upload
      if (file.size > 10 * 1024 * 1024) { // 10MB
        await this.performResumableUpload(upload, credentials);
      } else {
        await this.performDirectUpload(upload, credentials);
      }
      
      // Verify upload
      await this.verifyUpload(upload.id);
      
      // Notify completion
      this.onUploadComplete(upload);
    } catch (error) {
      this.onUploadError(upload, error);
      throw error;
    } finally {
      this.uploads.delete(upload.id);
    }
  }
  
  private async performResumableUpload(
    upload: Upload,
    credentials: ResumableUpload
  ) {
    const chunks = this.splitFileIntoChunks(upload.file, credentials.chunkSize);
    
    for (let i = 0; i < chunks.length; i++) {
      // Check if chunk already uploaded (resume support)
      if (await this.isChunkUploaded(credentials.uploadId, i)) {
        continue;
      }
      
      // Upload chunk with retry
      await this.uploadChunkWithRetry(
        chunks[i],
        credentials.chunkUrls[i],
        3 // max retries
      );
      
      // Update progress
      upload.progress = ((i + 1) / chunks.length) * 100;
      this.onUploadProgress(upload);
    }
  }
}
```

## 22.8 Document Processing

### Document Management System
```typescript
// Document Processing Pipeline
export class DocumentProcessor {
  // PDF processing
  async processPDF(file: Buffer): Promise<ProcessedDocument> {
    // Extract text for search
    const text = await this.extractPDFText(file);
    
    // Generate thumbnail
    const thumbnail = await this.generatePDFThumbnail(file);
    
    // Extract metadata
    const metadata = await this.extractPDFMetadata(file);
    
    // OCR if needed
    let ocrText = '';
    if (this.needsOCR(text)) {
      ocrText = await this.performOCR(file);
    }
    
    // Compress if large
    let compressed = file;
    if (file.length > 10 * 1024 * 1024) { // 10MB
      compressed = await this.compressPDF(file);
    }
    
    return {
      text: text || ocrText,
      thumbnail,
      metadata,
      compressed,
      searchable: true
    };
  }
  
  // Office document conversion
  async convertDocument(
    file: Buffer,
    fromFormat: string,
    toFormat: string
  ): Promise<Buffer> {
    const converter = new DocumentConverter({
      service: 'gotenberg',
      endpoint: process.env.GOTENBERG_URL
    });
    
    return converter.convert(file, {
      from: fromFormat,
      to: toFormat,
      options: {
        landscape: false,
        pageRanges: '1-',
        scale: 1,
        marginTop: 0,
        marginBottom: 0,
        marginLeft: 0,
        marginRight: 0
      }
    });
  }
  
  // Travel document processing
  async processTravelDocument(
    file: Buffer,
    type: TravelDocType
  ): Promise<TravelDocument> {
    switch (type) {
      case 'passport':
        return this.processPassport(file);
      case 'visa':
        return this.processVisa(file);
      case 'ticket':
        return this.processTicket(file);
      case 'itinerary':
        return this.processItinerary(file);
      default:
        return this.processGenericDocument(file);
    }
  }
  
  private async processPassport(file: Buffer): Promise<PassportData> {
    // Use OCR to extract passport data
    const mrzData = await this.extractMRZ(file);
    
    // Parse MRZ
    const parsed = this.parseMRZ(mrzData);
    
    // Extract photo
    const photo = await this.extractPassportPhoto(file);
    
    // Validate expiry
    const validity = this.validatePassportExpiry(parsed.expiryDate);
    
    return {
      number: parsed.documentNumber,
      nationality: parsed.nationality,
      surname: parsed.surname,
      givenNames: parsed.givenNames,
      dateOfBirth: parsed.dateOfBirth,
      expiryDate: parsed.expiryDate,
      isValid: validity.isValid,
      daysUntilExpiry: validity.daysRemaining,
      photo
    };
  }
}
```

## 22.9 Storage Optimization

### Storage Optimization Strategies
```typescript
// Storage Optimization System
export class StorageOptimizer {
  // Deduplication system
  async deduplicateFile(file: Buffer): Promise<DeduplicationResult> {
    // Calculate file hash
    const hash = await this.calculateHash(file);
    
    // Check if file exists
    const existing = await this.findByHash(hash);
    
    if (existing) {
      // File already exists, create reference
      return {
        isDuplicate: true,
        existingPath: existing.path,
        savedSpace: file.length
      };
    }
    
    // New file, store hash for future deduplication
    await this.storeHash(hash, file);
    
    return {
      isDuplicate: false,
      hash
    };
  }
  
  // Compression strategies
  async optimizeStorage(bucket: string): Promise<OptimizationReport> {
    const files = await this.listBucketFiles(bucket);
    const report: OptimizationReport = {
      totalFiles: files.length,
      totalSize: 0,
      optimizedSize: 0,
      savedSpace: 0,
      optimizations: []
    };
    
    for (const file of files) {
      report.totalSize += file.size;
      
      // Check if file can be optimized
      const optimization = await this.analyzeFile(file);
      
      if (optimization.possible) {
        const result = await this.optimizeFile(file, optimization);
        report.optimizations.push(result);
        report.optimizedSize += result.newSize;
        report.savedSpace += result.savedSpace;
      } else {
        report.optimizedSize += file.size;
      }
    }
    
    return report;
  }
  
  // Lifecycle management
  async applyLifecycleRules(bucket: string) {
    const rules = this.getLifecycleRules(bucket);
    
    for (const rule of rules) {
      if (rule.type === 'expiration') {
        await this.applyExpirationRule(bucket, rule);
      } else if (rule.type === 'transition') {
        await this.applyTransitionRule(bucket, rule);
      } else if (rule.type === 'cleanup') {
        await this.applyCleanupRule(bucket, rule);
      }
    }
  }
  
  private getLifecycleRules(bucket: string): LifecycleRule[] {
    return [
      {
        type: 'expiration',
        bucket: 'temp',
        condition: 'age > 24 hours',
        action: 'delete'
      },
      {
        type: 'transition',
        bucket: 'chat-media',
        condition: 'age > 30 days',
        action: 'move_to_archive'
      },
      {
        type: 'cleanup',
        bucket: 'exports',
        condition: 'age > 7 days',
        action: 'delete'
      }
    ];
  }
}
```

## 22.10 Security & Access Control

### Storage Security Implementation
```typescript
// Storage Security Layer
export const storageSecurity = {
  // Access Control
  accessControl: {
    authentication: 'Supabase Auth JWT',
    authorization: 'Row Level Security',
    signedUrls: {
      expiry: 3600, // 1 hour default
      maxExpiry: 86400, // 24 hours max
      ipRestriction: true
    }
  },
  
  // Encryption
  encryption: {
    atRest: {
      algorithm: 'AES-256-GCM',
      keyManagement: 'AWS KMS',
      keyRotation: 'Quarterly'
    },
    inTransit: {
      protocol: 'TLS 1.3',
      certificates: 'Managed by CloudFlare'
    }
  },
  
  // Content Security
  contentSecurity: {
    antivirus: {
      enabled: true,
      service: 'ClamAV',
      scanOn: 'upload',
      quarantine: true
    },
    contentValidation: {
      mimeTypeCheck: true,
      magicNumberValidation: true,
      fileExtensionWhitelist: true
    },
    sanitization: {
      images: 'Strip EXIF data',
      pdfs: 'Remove JavaScript',
      office: 'Macro removal'
    }
  },
  
  // DDoS Protection
  ddosProtection: {
    provider: 'CloudFlare',
    rules: [
      'Rate limiting per IP',
      'Challenge suspicious requests',
      'Block known bad actors'
    ]
  }
};

// RLS Policies for Storage
export const storagePolicies = `
-- Public read for avatars
CREATE POLICY "Avatars are publicly readable"
ON storage.objects FOR SELECT
USING (bucket_id = 'avatars');

-- Authenticated upload for avatars
CREATE POLICY "Users can upload their own avatar"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'avatars' AND
  auth.uid()::text = (storage.foldername(name))[1]
);

-- Private documents access
CREATE POLICY "Users can access their own documents"
ON storage.objects FOR ALL
USING (
  bucket_id = 'documents' AND
  auth.uid()::text = (storage.foldername(name))[1]
);

-- Trip media access for participants
CREATE POLICY "Trip participants can access trip media"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'trip-media' AND
  EXISTS (
    SELECT 1 FROM trip_participants
    WHERE trip_id = (storage.foldername(name))[1]::uuid
    AND user_id = auth.uid()
  )
);
`;
```

## 22.11 Backup & Recovery

### Backup Strategy
```typescript
// Backup and Recovery System
export class BackupService {
  // Backup configuration
  private backupConfig = {
    schedule: {
      full: 'Weekly on Sunday 02:00 UTC',
      incremental: 'Daily at 03:00 UTC',
      continuous: 'Real-time to replica'
    },
    retention: {
      daily: 7,
      weekly: 4,
      monthly: 12,
      yearly: 7
    },
    destinations: [
      {
        type: 'primary',
        provider: 'Supabase',
        region: 'us-east-1'
      },
      {
        type: 'secondary',
        provider: 'AWS S3',
        region: 'eu-west-1'
      },
      {
        type: 'archive',
        provider: 'AWS Glacier',
        region: 'us-west-2'
      }
    ]
  };
  
  // Automated backup process
  async performBackup(type: BackupType): Promise<BackupResult> {
    const startTime = Date.now();
    
    // List files to backup
    const files = await this.getFilesToBackup(type);
    
    // Create backup manifest
    const manifest = await this.createManifest(files, type);
    
    // Perform backup
    const results = await Promise.allSettled(
      this.backupConfig.destinations.map(dest =>
        this.backupToDestination(files, dest, manifest)
      )
    );
    
    // Verify backup integrity
    const verification = await this.verifyBackup(manifest);
    
    // Clean old backups
    await this.cleanOldBackups();
    
    return {
      type,
      filesBackedUp: files.length,
      totalSize: files.reduce((sum, f) => sum + f.size, 0),
      duration: Date.now() - startTime,
      destinations: results,
      verification,
      manifest
    };
  }
  
  // Recovery process
  async recoverFiles(
    pointInTime: Date,
    files?: string[]
  ): Promise<RecoveryResult> {
    // Find appropriate backup
    const backup = await this.findBackup(pointInTime);
    
    if (!backup) {
      throw new Error('No backup found for specified time');
    }
    
    // Load manifest
    const manifest = await this.loadManifest(backup.manifestId);
    
    // Determine files to recover
    const filesToRecover = files 
      ? manifest.files.filter(f => files.includes(f.path))
      : manifest.files;
    
    // Perform recovery
    const recovered = await Promise.allSettled(
      filesToRecover.map(file =>
        this.recoverFile(file, backup)
      )
    );
    
    // Verify recovered files
    const verification = await this.verifyRecovery(recovered);
    
    return {
      backup,
      filesRequested: filesToRecover.length,
      filesRecovered: recovered.filter(r => r.status === 'fulfilled').length,
      filesFailed: recovered.filter(r => r.status === 'rejected').length,
      verification
    };
  }
  
  // Point-in-time recovery
  async pointInTimeRecovery(
    bucket: string,
    timestamp: Date
  ): Promise<void> {
    // Create recovery point
    const recoveryPoint = await this.createRecoveryPoint(bucket);
    
    try {
      // Get file states at timestamp
      const fileStates = await this.getFileStatesAt(bucket, timestamp);
      
      // Restore each file to its state
      for (const state of fileStates) {
        await this.restoreFileState(state);
      }
      
      // Verify restoration
      await this.verifyRestoration(bucket, timestamp);
    } catch (error) {
      // Rollback on failure
      await this.rollbackToRecoveryPoint(recoveryPoint);
      throw error;
    }
  }
}
```

## 22.12 Monitoring & Analytics

### Storage Monitoring
```typescript
// Storage Analytics System
export class StorageAnalytics {
  // Usage metrics
  async getUsageMetrics(
    userId?: string,
    timeRange?: TimeRange
  ): Promise<UsageMetrics> {
    const metrics = await this.collectMetrics({
      userId,
      startTime: timeRange?.start,
      endTime: timeRange?.end
    });
    
    return {
      storage: {
        used: metrics.totalSize,
        limit: metrics.quotaLimit,
        percentage: (metrics.totalSize / metrics.quotaLimit) * 100
      },
      bandwidth: {
        upload: metrics.uploadBandwidth,
        download: metrics.downloadBandwidth,
        total: metrics.uploadBandwidth + metrics.downloadBandwidth
      },
      files: {
        count: metrics.fileCount,
        byType: metrics.filesByType,
        byBucket: metrics.filesByBucket
      },
      operations: {
        uploads: metrics.uploadCount,
        downloads: metrics.downloadCount,
        deletes: metrics.deleteCount,
        transforms: metrics.transformCount
      },
      costs: {
        storage: this.calculateStorageCost(metrics.totalSize),
        bandwidth: this.calculateBandwidthCost(metrics),
        operations: this.calculateOperationsCost(metrics),
        total: this.calculateTotalCost(metrics)
      }
    };
  }
  
  // Performance monitoring
  async getPerformanceMetrics(): Promise<PerformanceMetrics> {
    return {
      cdn: {
        hitRate: await this.getCDNHitRate(),
        bandwidthSaved: await this.getCDNBandwidthSaved(),
        avgResponseTime: await this.getCDNResponseTime()
      },
      upload: {
        avgSpeed: await this.getAvgUploadSpeed(),
        successRate: await this.getUploadSuccessRate(),
        avgDuration: await this.getAvgUploadDuration()
      },
      processing: {
        avgImageProcessTime: await this.getAvgImageProcessTime(),
        avgVideoProcessTime: await this.getAvgVideoProcessTime(),
        queueLength: await this.getProcessingQueueLength()
      }
    };
  }
  
  // Alert configuration
  private alerts = [
    {
      name: 'Storage quota exceeded',
      condition: 'usage.percentage > 90',
      severity: 'warning'
    },
    {
      name: 'High error rate',
      condition: 'errorRate > 5',
      severity: 'critical'
    },
    {
      name: 'CDN hit rate low',
      condition: 'cdn.hitRate < 80',
      severity: 'warning'
    }
  ];
}
```

## 22.13 Client Integration

### Storage SDK
```typescript
// Client Storage SDK
export class TripSyncStorage {
  private client: SupabaseClient;
  private uploadManager: UploadManager;
  
  constructor(config: StorageConfig) {
    this.client = createClient(config.url, config.anonKey);
    this.uploadManager = new UploadManager(this.client);
  }
  
  // Upload with progress tracking
  async upload(
    file: File,
    options?: UploadOptions
  ): Promise<UploadResult> {
    return this.uploadManager.upload(file, {
      bucket: options?.bucket || 'uploads',
      path: options?.path,
      onProgress: options?.onProgress,
      onError: options?.onError,
      transformations: options?.transformations
    });
  }
  
  // Download file
  async download(path: string, bucket: string): Promise<Blob> {
    const { data, error } = await this.client.storage
      .from(bucket)
      .download(path);
    
    if (error) throw error;
    return data;
  }
  
  // Get public URL
  getPublicUrl(path: string, bucket: string): string {
    const { data } = this.client.storage
      .from(bucket)
      .getPublicUrl(path);
    
    return data.publicUrl;
  }
  
  // Get signed URL for private files
  async getSignedUrl(
    path: string,
    bucket: string,
    expiresIn = 3600
  ): Promise<string> {
    const { data, error } = await this.client.storage
      .from(bucket)
      .createSignedUrl(path, expiresIn);
    
    if (error) throw error;
    return data.signedUrl;
  }
  
  // Delete file
  async delete(paths: string[], bucket: string): Promise<void> {
    const { error } = await this.client.storage
      .from(bucket)
      .remove(paths);
    
    if (error) throw error;
  }
  
  // List files
  async list(
    bucket: string,
    path?: string,
    options?: ListOptions
  ): Promise<FileObject[]> {
    const { data, error } = await this.client.storage
      .from(bucket)
      .list(path, {
        limit: options?.limit,
        offset: options?.offset,
        sortBy: options?.sortBy
      });
    
    if (error) throw error;
    return data;
  }
}

// React hook for storage
export function useStorage() {
  const storage = useMemo(() => new TripSyncStorage({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL!,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  }), []);
  
  return {
    upload: storage.upload.bind(storage),
    download: storage.download.bind(storage),
    getUrl: storage.getPublicUrl.bind(storage),
    getSignedUrl: storage.getSignedUrl.bind(storage),
    delete: storage.delete.bind(storage),
    list: storage.list.bind(storage)
  };
}
```