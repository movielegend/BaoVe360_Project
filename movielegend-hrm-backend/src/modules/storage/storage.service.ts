import { Injectable } from '@nestjs/common';

export interface UploadInput {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}

export interface StorageService {
  upload(input: UploadInput): Promise<string>;
  delete(url: string): Promise<void>;
  getPublicUrl(path: string): string;
}

@Injectable()
export class LocalStorageService implements StorageService {
  async upload(input: UploadInput): Promise<string> {
    return Promise.resolve(this.getPublicUrl(`local/${Date.now()}-${input.fileName}`));
  }

  async delete(_url: string): Promise<void> {
    return Promise.resolve();
  }

  getPublicUrl(path: string): string {
    return `/uploads/${path}`;
  }
}
