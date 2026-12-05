import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsBoolean, IsInt, IsOptional, IsString, Max, Min } from "class-validator";
import type { Response } from "express";
import { Roles } from "../auth/roles.decorator";
import { SystemService } from "./system.service";

interface UploadedMulterFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

class CreateBackupDto {
  @IsOptional()
  @IsString()
  notes?: string;
}

class UpdateBackupScheduleDto {
  @IsBoolean()
  enabled!: boolean;

  @IsString()
  cronTime!: string;

  @IsInt()
  @Min(1)
  @Max(90)
  retentionCount!: number;
}

@Controller("system")
export class SystemController {
  constructor(private readonly systemService: SystemService) {}

  @Get("audit-logs")
  listAuditLogs(
    @Query("q") q?: string,
    @Query("action") action?: string,
    @Query("entityName") entityName?: string,
    @Query("actorUserId") actorUserId?: string,
    @Query("fromDate") fromDate?: string,
    @Query("toDate") toDate?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string
  ) {
    return this.systemService.listAuditLogs({
      q,
      action,
      entityName,
      actorUserId,
      fromDate,
      toDate,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20
    });
  }

  @Get("audit-logs/export")
  async exportAuditLogs(
    @Res() res: Response,
    @Query("q") q?: string,
    @Query("action") action?: string,
    @Query("entityName") entityName?: string,
    @Query("actorUserId") actorUserId?: string,
    @Query("fromDate") fromDate?: string,
    @Query("toDate") toDate?: string
  ) {
    const { fileName, content } = await this.systemService.exportAuditLogsCsv({
      q,
      action,
      entityName,
      actorUserId,
      fromDate,
      toDate
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.send(content);
  }

  @Get("backups")
  listBackups() {
    return this.systemService.listBackups();
  }

  @Post("backups")
  @Roles("admin")
  createBackup(@Body() body: CreateBackupDto) {
    return this.systemService.createBackup({
      triggerType: "MANUAL",
      notes: body?.notes
    });
  }

  @Get("backups/:id/download")
  async downloadBackup(@Param("id") id: string, @Res() res: Response) {
    const file = await this.systemService.getBackupFile(id);
    res.download(file.absolutePath, file.fileName);
  }

  @Post("backups/:id/restore")
  @Roles("admin")
  restoreBackup(@Param("id") id: string) {
    return this.systemService.restoreFromBackupId(id);
  }

  @Post("backups/restore-upload")
  @Roles("admin")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 50 * 1024 * 1024 }
    })
  )
  restoreUpload(@UploadedFile() file?: UploadedMulterFile) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn tệp sao lưu (.json) để khôi phục.");
    }
    return this.systemService.restoreFromUploadedBuffer(file.buffer, file.originalname);
  }

  @Delete("backups/:id")
  @Roles("admin")
  deleteBackup(@Param("id") id: string) {
    return this.systemService.deleteBackup(id);
  }

  @Get("backup-schedule")
  getBackupSchedule() {
    return this.systemService.getBackupSchedule();
  }

  @Put("backup-schedule")
  @Roles("admin")
  updateBackupSchedule(@Body() body: UpdateBackupScheduleDto) {
    return this.systemService.updateBackupSchedule(body);
  }
}
