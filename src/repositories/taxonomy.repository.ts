import type { TaxonomyKind } from '@prisma/client';
import { prisma } from '../config/prisma';

export const taxonomyRepository = {
  async listByKind(userId: string, kind: TaxonomyKind): Promise<string[]> {
    const rows = await prisma.customTaxonomy.findMany({
      where: { userId, kind },
      orderBy: { name: 'asc' },
      select: { name: true },
    });
    return rows.map((row) => row.name);
  },

  async upsertCustom(userId: string, kind: TaxonomyKind, name: string) {
    return prisma.customTaxonomy.upsert({
      where: {
        userId_kind_name: { userId, kind, name },
      },
      update: {},
      create: { userId, kind, name },
    });
  },
};
