import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyJwt } from "@/lib/auth";
import { fromPrismaMetadata } from "@/lib/document-metadata";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get("auth_token")?.value;
    if (!token) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    const payload = await verifyJwt(token);
    if (!payload?.id) {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    const isAdmin = payload.role === "admin";

    const fileWhere = isAdmin
      ? { type: "pdf" }
      : {
          type: "pdf",
          accessLevel: "all" as const,
          OR: [{ ownerId: payload.id }, { shared: true }],
          NOT: { folder: { accessLevel: "admin" as const } },
        };

    const folderWhere = isAdmin
      ? {}
      : {
          accessLevel: "all" as const,
          OR: [{ ownerId: payload.id }, { shared: true }],
        };

    const [files, folders] = await Promise.all([
      prisma.file.findMany({
        where: fileWhere,
        select: { name: true, documentMetadata: true },
        take: 500,
      }),
      prisma.folder.findMany({
        where: folderWhere,
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const documentTypes = new Set<string>();
    const categories = new Set<string>();
    const organizations = new Set<string>();
    const languages = new Set<string>();

    for (const file of files) {
      const meta = fromPrismaMetadata(file.documentMetadata, file.name);
      if (meta.documentType) documentTypes.add(meta.documentType);
      if (meta.category) categories.add(meta.category);
      if (meta.organization) organizations.add(meta.organization);
      if (meta.language) languages.add(meta.language);
    }

    const sortAlpha = (s: Set<string>) =>
      Array.from(s).sort((a, b) => a.localeCompare(b));

    return NextResponse.json({
      documentTypes: sortAlpha(documentTypes),
      categories: sortAlpha(categories),
      organizations: sortAlpha(organizations),
      languages: sortAlpha(languages),
      folders,
    });
  } catch (err) {
    console.error("Filter options fetch error:", err);
    return NextResponse.json({ error: "Failed to load filter options" }, { status: 500 });
  }
}
