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

    const fileWhere: Record<string, unknown> = {
      type: "pdf",
      processingStatus: "ready",
    };

    if (!isAdmin) {
      fileWhere.accessLevel = "all";
      fileWhere.OR = [{ ownerId: payload.id }, { shared: true }];
      fileWhere.NOT = {
        folder: {
          accessLevel: "admin",
        },
      };
    }

    const files = await prisma.file.findMany({
      where: fileWhere,
      include: {
        documentMetadata: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 150,
    });

    const documents = files.map((f) => {
      const meta = fromPrismaMetadata(f.documentMetadata, f.name);
      return {
        id: f.id,
        name: f.name,
        title: meta.title,
        documentType: meta.documentType,
        category: meta.category,
        author: meta.author,
        organization: meta.organization,
        documentDate: meta.documentDate,
        referenceNumber: meta.referenceNumber,
        keywords: meta.keywords,
        isScanned: f.isScanned,
        accessLevel: f.accessLevel,
        shared: f.shared,
      };
    });

    return NextResponse.json({ documents });
  } catch (error) {
    console.error("Failed to fetch accessible documents for chat:", error);
    return NextResponse.json({ error: "Failed to fetch documents." }, { status: 500 });
  }
}
