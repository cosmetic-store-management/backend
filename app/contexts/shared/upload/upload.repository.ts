import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

function mapUploadRow(row: any) {
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
    size: row.sizeBytes,
    data: row.data ? Buffer.from(row.data) : Buffer.alloc(0),
  };
}

@injectable()
export class UploadRepository {
  async saveFile(
    filename: string,
    mimeType: string,
    size: number,
    data: Buffer,
  ) {
    const row = await prisma.upload.create({
      data: {
        filename,
        mimeType,
        sizeBytes: size,
        url: `/api/upload/${filename}`,
        data: new Uint8Array(data),
      },
    });
    return mapUploadRow(row);
  }

  async getFileByFilename(filename: string) {
    const row = await prisma.upload.findUnique({ where: { filename } });
    return mapUploadRow(row);
  }

  async deleteFileByFilename(filename: string) {
    const res = await prisma.upload.deleteMany({ where: { filename } });
    return { deletedCount: res.count };
  }
}
