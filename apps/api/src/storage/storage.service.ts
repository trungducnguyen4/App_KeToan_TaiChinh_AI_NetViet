import { Injectable, Logger } from "@nestjs/common";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private client: SupabaseClient | null = null;

  constructor() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (url && key && key !== "YOUR_SUPABASE_SECRET_KEY") {
      this.client = createClient(url, key, {
        auth: { autoRefreshToken: false, persistSession: false }
      });
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async upload(bucket: "attachments" | "backups", objectPath: string, data: Buffer, contentType: string) {
    if (!this.client) return null;
    const { error } = await this.client.storage.from(bucket).upload(objectPath, data, {
      contentType,
      upsert: true
    });
    if (error) {
      this.logger.error(`Supabase Storage upload failed (${bucket}/${objectPath}): ${error.message}`);
      throw new Error(`Upload Supabase Storage thất bại: ${error.message}`);
    }
    return { bucket, path: objectPath };
  }

  async download(bucket: "attachments" | "backups", objectPath: string): Promise<Buffer> {
    if (!this.client) {
      throw new Error("Supabase Storage chưa được cấu hình.");
    }
    const { data, error } = await this.client.storage.from(bucket).download(objectPath);
    if (error || !data) {
      throw new Error(`Tải tệp từ Supabase Storage thất bại: ${error?.message || "Not found"}`);
    }
    return Buffer.from(await data.arrayBuffer());
  }

  async createSignedUrl(bucket: "attachments" | "backups", objectPath: string, expiresInSeconds = 300): Promise<string> {
    if (!this.client) {
      throw new Error("Supabase Storage chưa được cấu hình.");
    }
    const { data, error } = await this.client.storage.from(bucket).createSignedUrl(objectPath, expiresInSeconds);
    if (error || !data?.signedUrl) {
      throw new Error(`Không thể tạo signed URL: ${error?.message || "Unknown error"}`);
    }
    return data.signedUrl;
  }

  async remove(bucket: "attachments" | "backups", objectPath: string) {
    if (!this.client) return;
    const { error } = await this.client.storage.from(bucket).remove([objectPath]);
    if (error) {
      this.logger.warn(`Không thể xóa ${bucket}/${objectPath}: ${error.message}`);
    }
  }
}
