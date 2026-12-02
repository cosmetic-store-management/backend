import { injectable } from "tsyringe";
import { prisma } from "../../../shared/database/prisma.js";

function mapSetting(row: any) {
  if (!row) return null;
  const val = (row.value as Record<string, any>) || {};
  return {
    ...val,
    _id: row.id,
    id: row.id,
    key: row.key,
    value: row.value,
    updatedAt: row.updatedAt,
  };
}

@injectable()
export class SettingRepository {
  async findByKey(key: string) {
    const row = await prisma.setting.findUnique({ where: { key } });
    return mapSetting(row);
  }

  async findByKeyLean(key: string) {
    const row = await prisma.setting.findUnique({ where: { key } });
    return mapSetting(row);
  }

  async create(data: { key: string; [k: string]: any }) {
    const { key, ...rest } = data;
    const row = await prisma.setting.upsert({
      where: { key },
      update: { value: rest },
      create: { key, value: rest },
    });
    return mapSetting(row);
  }

  async save(doc: { key: string; [k: string]: any }) {
    const { key, _id, id, updatedAt, value, ...rest } = doc;
    const payload = Object.keys(rest).length > 0 ? rest : value || {};
    const row = await prisma.setting.upsert({
      where: { key },
      update: { value: payload },
      create: { key, value: payload },
    });
    return mapSetting(row);
  }
}
